// Optional SDK experiment. Produces a reviewable request, never sends it.
// Match only against metadata that the caller obtained separately.
function doi(value) {
  if (typeof value !== "string" || !/^10\.\d{4,9}\/[^\s?#]{1,180}$/i.test(value))
    throw Error("Invalid DOI");
  return value.toLowerCase();
}
export function metadataRequest(provider, value) {
  const encoded = encodeURIComponent(doi(value));
  if (provider === "crossref") return "https://api.crossref.org/works/" + encoded;
  if (provider === "datacite") return "https://api.datacite.org/dois/" + encoded;
  throw Error("Unknown provider");
}
function field(value) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" || /[\p{Cc}]/u.test(value) || value.length > 2000)
    throw Error("Unsupported field");
  return value.trim();
}
export function compareMetadata(source, metadata, provider = "csl") {
  const item =
    provider === "crossref"
      ? metadata.message
      : provider === "datacite"
        ? metadata.data.attributes
        : provider === "csl"
          ? metadata
          : null;
  if (!item || doi(item.DOI ?? item.doi) !== doi(source.doi)) throw Error("Unmatched DOI");
  const title = field(
    Array.isArray(item.title) ? item.title[0] : (item.title ?? item.titles?.[0]?.title),
  );
  const year = String(item.issued?.["date-parts"]?.[0]?.[0] ?? item.publicationYear ?? "");
  return {
    source: { ...source },
    candidate: { provider, title, year: /^\d{4}$/.test(year) ? year : "", doi: doi(source.doi) },
    reviewRequired: true,
  };
}
export function bibliography(records, format) {
  if (!["ris", "bibtex"].includes(format)) throw Error("Use ris or bibtex");
  return records
    .map((r, i) => {
      const entries = [
        ["title", "TI", field(r.title)],
        ["author", "AU", field(r.author)],
        ["year", "PY", field(r.year)],
        ["doi", "DO", field(r.doi)],
        ["url", "UR", field(r.url)],
      ].filter((row) => row[2]);
      if (!entries.length) throw Error("Missing bibliographic data");
      if (format === "bibtex" && entries.some(([, , v]) => /[{}\\]/.test(v)))
        throw Error("Unsafe BibTeX field");
      return format === "ris"
        ? ["TY  - GEN", ...entries.map(([, k, v]) => k + "  - " + v), "ER  -"].join("\n")
        : "@misc{ce" +
            (i + 1) +
            ",\n" +
            entries
              .map(([k, , v]) => "  " + k + " = {" + v.replace(/[\\%#$&_]/g, "\\$&") + "}")
              .join(",\n") +
            "\n}";
    })
    .join("\n\n");
}
