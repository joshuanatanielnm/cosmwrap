import { FAQ } from "@/lib/faq";
import { CHAINS } from "@/lib/chains";
import { absoluteUrl, AUTHOR, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site";

/** Renders schema.org data as a script tag; `<` is escaped so content cannot close the tag. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
  );
}

export function homeJsonLd(): Record<string, unknown> {
  const site = `${SITE_URL}/#website`;
  const author = { "@type": "Person", "@id": `${AUTHOR.url}#person`, name: AUTHOR.name, url: AUTHOR.url };
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": site,
        url: absoluteUrl("/"),
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        inLanguage: "en",
        publisher: author,
      },
      {
        "@type": "WebApplication",
        "@id": `${SITE_URL}/#decoder`,
        name: `${SITE_TITLE} · ${SITE_NAME}`,
        url: absoluteUrl("/"),
        description: SITE_DESCRIPTION,
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Any (runs in the browser)",
        browserRequirements: "Requires JavaScript",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        image: absoluteUrl("/opengraph-image"),
        featureList: [
          "Decode Cosmos SDK transactions from a tx hash, base64 or hex",
          "Unpack google.protobuf.Any messages recursively",
          "Decode ABCI query responses",
          "Automatic message type detection with confidence",
          "Show unknown protobuf fields instead of dropping them",
          "Share links that decode again when opened",
        ],
        about: CHAINS.filter((c) => c.name !== "devnet").map((c) => ({ "@type": "Thing", name: c.prettyName })),
        isPartOf: { "@id": site },
        author,
        creator: author,
      },
      {
        "@type": "FAQPage",
        "@id": `${SITE_URL}/#faq`,
        mainEntity: FAQ.map(({ q, a }) => ({
          "@type": "Question",
          name: q,
          acceptedAnswer: { "@type": "Answer", text: a },
        })),
      },
    ],
  };
}
