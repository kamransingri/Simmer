/**
 * Downloads recipe pages from the Wikibooks Cookbook through the free MediaWiki API.
 * Only the update script uses this (`npm run update:wikibooks`); the app itself reads the saved snapshot.
 * The text of the pages is CC BY-SA 4.0. Requests are paced as `mediawiki.ts` describes.
 */
import { type FetchFn, getJson, PAUSE_BETWEEN_REQUESTS_MS, realFetch, realSleep, type SleepFn } from "./mediawiki";

export { USER_AGENT } from "./mediawiki";

const API = "https://en.wikibooks.org/w/api.php";
/** The "Cookbook:" namespace, where recipe pages live. */
const COOKBOOK_NAMESPACE = 102;
const PAGES_PER_REQUEST = 50;

export interface WikiPage {
  pageId: number;
  /** For example "Cookbook:Banana Bread I". */
  title: string;
  wikitext: string;
}

interface ApiBody {
  error?: { code?: string };
  continue?: Record<string, string>;
  query?: {
    categorymembers?: { pageid: number; title: string }[];
    pages?: {
      pageid?: number;
      title: string;
      revisions?: { slots: { main: { content: string } } }[];
    }[];
  };
}

/** Every page in Category:Recipes that is in the Cookbook namespace. */
export async function listRecipePages(
  fetchFn: FetchFn = realFetch,
  sleep: SleepFn = realSleep,
): Promise<{ pageId: number; title: string }[]> {
  const pages: { pageId: number; title: string }[] = [];
  let more: Record<string, string> | undefined = {};
  while (more) {
    const body: ApiBody = await getJson<ApiBody>(
      API,
      {
        action: "query",
        list: "categorymembers",
        cmtitle: "Category:Recipes",
        cmnamespace: String(COOKBOOK_NAMESPACE),
        cmtype: "page",
        cmlimit: "500",
        ...more,
      },
      fetchFn,
      sleep,
    );
    for (const member of body.query?.categorymembers ?? []) pages.push({ pageId: member.pageid, title: member.title });
    more = body.continue;
    if (more) await sleep(PAUSE_BETWEEN_REQUESTS_MS);
  }
  return pages;
}

/**
 * The page text of each page, fifty at a time, handed to `onBatch` as it arrives so a stopped download can be
 * resumed. Pages that were deleted in the meantime are skipped.
 */
export async function fetchPageTexts(
  pageIds: number[],
  onBatch: (pages: WikiPage[], done: number, total: number) => void,
  fetchFn: FetchFn = realFetch,
  sleep: SleepFn = realSleep,
): Promise<void> {
  for (let start = 0; start < pageIds.length; start += PAGES_PER_REQUEST) {
    const batch = pageIds.slice(start, start + PAGES_PER_REQUEST);
    const body = await getJson<ApiBody>(
      API,
      { action: "query", prop: "revisions", rvprop: "content", rvslots: "main", pageids: batch.join("|") },
      fetchFn,
      sleep,
    );
    const pages: WikiPage[] = [];
    for (const page of body.query?.pages ?? []) {
      const wikitext = page.revisions?.[0]?.slots.main.content;
      if (page.pageid !== undefined && wikitext !== undefined) {
        pages.push({ pageId: page.pageid, title: page.title, wikitext });
      }
    }
    onBatch(pages, Math.min(start + PAGES_PER_REQUEST, pageIds.length), pageIds.length);
    if (start + PAGES_PER_REQUEST < pageIds.length) await sleep(PAUSE_BETWEEN_REQUESTS_MS);
  }
}
