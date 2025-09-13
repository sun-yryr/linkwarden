import { RssSubscription } from "@prisma/client";
import { hasPassedLimit } from "./verifyCapacity";
import Parser from "rss-parser";
import { prisma } from "@linkwarden/prisma";

export const rssHandler = async (
  rssSubscription: RssSubscription,
  parser: Parser
) => {
  try {
    console.log(
      "\x1b[34m%s\x1b[0m",
      `[RSS][DEBUG] Start processing subscription id=${rssSubscription.id} name="${rssSubscription.name}" url=${rssSubscription.url}`
    );

    const fetchStartedAt = Date.now();
    const feed = await parser.parseURL(rssSubscription.url);
    console.log(
      "\x1b[34m%s\x1b[0m",
      `[RSS][DEBUG] Parsed feed title="${feed.title}" items=${feed.items?.length ?? 0} in ${Date.now() - fetchStartedAt}ms id=${rssSubscription.id}`
    );

    const feedLastPubDate =
      feed.lastBuildDate ??
      feed.items.reduce((acc, item) => {
        const itemPubDate = item.pubDate ? new Date(item.pubDate) : null;
        return itemPubDate && itemPubDate > acc ? itemPubDate : acc;
      }, new Date(0));

    if (!feedLastPubDate)
      throw new Error(
        `No lastBuildDate or pubDate found in the following RSS feed: ${rssSubscription.url} id=${rssSubscription.id}`
      );

    console.log(
      "\x1b[34m%s\x1b[0m",
      `[RSS][DEBUG] feedLastPubDate=${new Date(feedLastPubDate).toISOString()} lastProcessed=${rssSubscription.lastBuildDate ? new Date(rssSubscription.lastBuildDate).toISOString() : "<none>"} id=${rssSubscription.id}`
    );

    if (
      !rssSubscription.lastBuildDate ||
      (rssSubscription.lastBuildDate &&
        new Date(rssSubscription.lastBuildDate) < new Date(feedLastPubDate))
    ) {
      console.log(
        "\x1b[34m%s\x1b[0m",
        `Processing new RSS feed items for ${rssSubscription.name} id=${rssSubscription.id}`
      );

      const newItems = feed.items.filter((item) => {
        const itemPubDate = item.pubDate ? new Date(item.pubDate) : null;
        return itemPubDate && itemPubDate > rssSubscription.lastBuildDate!;
      });

      console.log(
        "\x1b[34m%s\x1b[0m",
        `[RSS][DEBUG] Found ${newItems.length} new items to create id=${rssSubscription.id}`
      );

      const hasTooManyLinks = await hasPassedLimit(
        rssSubscription.ownerId,
        newItems.length
      );

      if (hasTooManyLinks) {
        console.log(
          "\x1b[34m%s\x1b[0m",
          `User ${rssSubscription.ownerId} has too many links. Skipping new RSS feed items. id=${rssSubscription.id}`
        );
        return;
      }

      // Create all links concurrently
      const createStartedAt = Date.now();
      await Promise.all(
        newItems.map(async (item) => {
          return prisma.link.create({
            data: {
              name: item.title,
              url: item.link,
              type: "url",
              createdBy: {
                connect: {
                  id: rssSubscription.ownerId,
                },
              },
              collection: {
                connect: {
                  id: rssSubscription.collectionId,
                },
              },
            },
          });
        })
      );

      console.log(
        "\x1b[34m%s\x1b[0m",
        `[RSS][DEBUG] Created ${newItems.length} links in ${Date.now() - createStartedAt}ms id=${rssSubscription.id}`
      );

      // Update the lastBuildDate in the database
      await prisma.rssSubscription.update({
        where: { id: rssSubscription.id },
        data: { lastBuildDate: new Date(feedLastPubDate) },
      });

      console.log(
        "\x1b[34m%s\x1b[0m",
        `[RSS][DEBUG] Updated lastBuildDate to ${new Date(feedLastPubDate).toISOString()} for subscription id=${rssSubscription.id} lastBuildDate=${new Date(feedLastPubDate).toISOString()}`
      );
    }
  } catch (error) {
    console.error(
      "\x1b[34m%s\x1b[0m",
      `Error processing RSS feed ${rssSubscription.url}: id=${rssSubscription.id}`,
      error
    );
  }
};
