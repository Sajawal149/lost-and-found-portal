// Compare only public fields. Ownership still requires review of the private answer.
export function matches(report, items) {
  const terms = (text) =>
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 2)
  const keywords = new Set(terms(report.title))
  return items
    .filter(
      (other) =>
        !other.mine &&
        other.moderation === 'Approved' &&
        other.status === 'Open' &&
        report.type !== other.type &&
        report.category === other.category &&
        (report.location.toLowerCase() === other.location.toLowerCase() ||
          terms(other.title).some((word) => keywords.has(word))),
    )
    .slice(0, 3)
}
