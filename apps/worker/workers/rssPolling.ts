import { prisma } from "@linkwarden/prisma";
import Parser from "rss-parser";
import { delay, rssHandler } from "@linkwarden/lib";

const pollingIntervalInSeconds =
  (Number(process.env.NEXT_PUBLIC_RSS_POLLING_INTERVAL_MINUTES) || 60) * 60; // Default to one hour if not set

export async function startRSSPolling() {
  console.log("\x1b[34m%s\x1b[0m", "Starting RSS polling...");
  console.log(
    "\x1b[34m%s\x1b[0m",
    `[RSS][DEBUG] Polling interval set to ${pollingIntervalInSeconds}s`
  );
  while (true) {
    const loopStartedAt = Date.now();
    const rssSubscriptions = await prisma.rssSubscription.findMany({});

    console.log(
      "\x1b[34m%s\x1b[0m",
      `[RSS][DEBUG] ${new Date().toISOString()} - Fetched ${rssSubscriptions.length} RSS subscriptions`
    );

    const parser = new Parser();

    await Promise.all(
      rssSubscriptions.map((rssSubscription) =>
        rssHandler(rssSubscription, parser)
      )
    );

    console.log(
      "\x1b[34m%s\x1b[0m",
      `[RSS][DEBUG] Poll loop dispatched in ${Date.now() - loopStartedAt}ms (handlers may still be running)`
    );

    await delay(pollingIntervalInSeconds);
  }
}
