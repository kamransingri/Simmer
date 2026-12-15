/**
 * Looks up photos on Wikipedia and Wikimedia Commons, for the update script (`npm run update:wikibooks-images`).
 * The app itself only shows the results that were saved with the recipes.
 */
import { acceptedPhoto, type CommonsFileInfo, type DishPhoto, isFoodArticle } from "../domain/dishImages";
import { type FetchFn, getJson, PAUSE_BETWEEN_REQUESTS_MS, realFetch, realSleep, type SleepFn } from "./mediawiki";

const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
const WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php";
const TITLES_PER_REQUEST = 50;

/** Pages that title lookups return, whatever the wiki. */
interface Pages<Page> {
  error?: { code?: string };
  continue?: Record<string, string>;
  query?: {
    pages?: Page[];
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
  };
}

/** What Wikipedia says about a title: the article it leads to, and whether it has a food photo. */
export interface ArticleInfo {
  /** The article's real title, after redirects. Null when no such article exists. */
  title: string | null;
  /** The Commons file name of the article's main picture. */
  pictureFile: string | null;
  isFood: boolean;
  isDisambiguation: boolean;
}

interface ArticlePage {
  title: string;
  missing?: boolean;
  pageimage?: string;
  categories?: { title: string }[];
  pageprops?: { disambiguation?: string };
}

interface FilePage {
  title: string;
  missing?: boolean;
  imageinfo?: {
    mime: string;
    width: number;
    height: number;
    extmetadata?: Record<string, { value?: string } | undefined>;
  }[];
}

function chunks<Item>(items: readonly Item[], size: number): Item[][] {
  const groups: Item[][] = [];
  for (let start = 0; start < items.length; start += size) groups.push(items.slice(start, start + size));
  return groups;
}

/** Follows "A was written as B" chains, so a requested title can be matched to the page that came back. */
function finalTitle(requested: string, body: Pages<unknown>): string {
  let title = requested;
  for (const step of [body.query?.normalized ?? [], body.query?.redirects ?? []]) {
    title = step.find((change) => change.from === title)?.to ?? title;
  }
  return title;
}

/**
 * For each Wikipedia title, the article it leads to and its main picture. Titles are asked about fifty at a
 * time; `onBatch` gets each batch as it arrives so a stopped run can be resumed.
 */
export async function lookUpArticles(
  titles: readonly string[],
  onBatch: (found: Map<string, ArticleInfo>, done: number, total: number) => void,
  fetchFn: FetchFn = realFetch,
  sleep: SleepFn = realSleep,
): Promise<void> {
  let done = 0;
  for (const batch of chunks(titles, TITLES_PER_REQUEST)) {
    const pages = new Map<string, ArticlePage>();
    let body: Pages<ArticlePage> = {};
    let more: Record<string, string> | undefined = {};
    while (more) {
      const part: Pages<ArticlePage> = await getJson<Pages<ArticlePage>>(
        WIKIPEDIA_API,
        {
          action: "query",
          titles: batch.join("|"),
          redirects: "1",
          prop: "pageimages|categories|pageprops",
          piprop: "name",
          ppprop: "disambiguation",
          cllimit: "max",
          clshow: "!hidden",
          ...more,
        },
        fetchFn,
        sleep,
      );
      body = body.query ? mergeNotes(body, part) : part;
      for (const page of part.query?.pages ?? []) {
        const known = pages.get(page.title);
        pages.set(page.title, {
          ...page,
          categories: [...(known?.categories ?? []), ...(page.categories ?? [])],
          pageimage: page.pageimage ?? known?.pageimage,
        });
      }
      more = part.continue;
      await sleep(PAUSE_BETWEEN_REQUESTS_MS);
    }
    const found = new Map<string, ArticleInfo>();
    for (const requested of batch) {
      const page = pages.get(finalTitle(requested, body));
      found.set(
        requested,
        !page || page.missing
          ? { title: null, pictureFile: null, isFood: false, isDisambiguation: false }
          : {
              title: page.title,
              pictureFile: page.pageimage ?? null,
              isFood: isFoodArticle((page.categories ?? []).map((category) => category.title)),
              isDisambiguation: page.pageprops?.disambiguation !== undefined,
            },
      );
    }
    done += batch.length;
    onBatch(found, done, titles.length);
  }
}

/** Combines the "written as" notes of two parts of one answer (long answers arrive in several parts). */
function mergeNotes(first: Pages<ArticlePage>, second: Pages<ArticlePage>): Pages<ArticlePage> {
  return {
    ...first,
    query: {
      ...first.query,
      normalized: [...(first.query?.normalized ?? []), ...(second.query?.normalized ?? [])],
      redirects: [...(first.query?.redirects ?? []), ...(second.query?.redirects ?? [])],
    },
  };
}

/**
 * For each Commons file name, the photo that may be shown (author and license), or null when it may not be used.
 * Files are asked about fifty at a time; `onBatch` gets each batch as it arrives.
 */
export async function lookUpPhotos(
  files: readonly string[],
  onBatch: (found: Map<string, Omit<DishPhoto, "article"> | null>, done: number, total: number) => void,
  fetchFn: FetchFn = realFetch,
  sleep: SleepFn = realSleep,
): Promise<void> {
  let done = 0;
  for (const batch of chunks(files, TITLES_PER_REQUEST)) {
    const body = await getJson<Pages<FilePage>>(
      COMMONS_API,
      {
        action: "query",
        titles: batch.map((file) => `File:${file}`).join("|"),
        redirects: "1",
        prop: "imageinfo",
        iiprop: "mime|size|extmetadata",
      },
      fetchFn,
      sleep,
    );
    const byTitle = new Map((body.query?.pages ?? []).map((page) => [page.title, page]));
    const found = new Map<string, Omit<DishPhoto, "article"> | null>();
    for (const file of batch) {
      const page = byTitle.get(finalTitle(`File:${file}`, body));
      const info = page?.imageinfo?.[0];
      const metadata = info?.extmetadata;
      const accepted =
        info &&
        acceptedPhoto({
          mime: info.mime,
          width: info.width,
          height: info.height,
          license: metadata?.LicenseShortName?.value ?? "",
          authorHtml: metadata?.Artist?.value ?? metadata?.Credit?.value ?? "",
        } satisfies CommonsFileInfo);
      found.set(
        file,
        info && accepted ? { file: page.title.replace(/^File:/, ""), ...accepted, width: info.width } : null,
      );
    }
    done += batch.length;
    onBatch(found, done, files.length);
    await sleep(PAUSE_BETWEEN_REQUESTS_MS);
  }
}
