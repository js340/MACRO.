/** Open Food Facts stores brands as tags: lower case, anything else becomes a dash ("Sainsbury's" -> "sainsbury-s"). */
const brandTag = (word: string) => word.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')

/** Each word must be in the name or be the brand, so "tesco chicken sandwich" finds Tesco's chicken sandwiches
 *  without a list of shops. Name matches score higher, so "banana" finds bananas before a brand called Banana. */
export function brandQuery(query: string): string {
  const words = query.replace(/[^\p{L}\p{N}\s%&'-]/gu, ' ').split(/\s+/).filter(Boolean)
  return words.map(w => {
    const tag = brandTag(w)
    return tag ? `("${w}"^4 OR brands:"xx:${tag}")` : `"${w}"`
  }).join(' ')
}
