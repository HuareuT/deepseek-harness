/** Line-oriented managed-block helpers for profile patch files. */

/**
 * Remove every managed block between two marker comments, preserving all other lines byte-for-byte.
 * @param content - Profile patch text.
 * @param begin - Begin marker comment text.
 * @param end - End marker comment text.
 * @returns the content without any managed block.
 */
export function removeManagedBlocks(content: string, begin: string, end: string): string {
  const kept: string[] = []
  let inside = false
  for (const line of content.split('\n')) {
    const text = line.trim()
    if (text === begin) {
      inside = true
      continue
    }
    if (inside) {
      if (text === end) inside = false
      continue
    }
    kept.push(line)
  }
  return kept.join('\n')
}

/**
 * Insert a managed block into profile patch content without parsing YAML.
 *
 * Insertion is safe when the top level is, or would become, a YAML entry list: the
 * template's `[]` line is replaced in place, an existing top-level sequence gains the
 * block as its first entry below the leading comments, and comment-only or empty
 * content gains it after the comments. The block leads the list so rows other writers
 * append to the file land after the end marker, outside the managed region.
 * Any other top-level shape (a mapping, a scalar) returns undefined so the caller
 * leaves the user's file untouched instead of writing YAML the Host cannot load.
 * @param content - Profile patch text without a managed block.
 * @param block - Managed block text, terminated by one newline.
 * @returns the new patch text, or undefined when insertion cannot stay loadable.
 */
export function insertManagedBlock(content: string, block: string): string | undefined {
  const blockLines = block.slice(0, -1).split('\n')
  const lines = content === '' ? [] : content.split('\n')
  // A trailing newline produces one empty final element; re-attach it on write.
  const trailingNewline = lines.length > 0 && lines[lines.length - 1] === ''
  const body = trailingNewline ? lines.slice(0, -1) : [...lines]
  const firstContent = body.findIndex((line) => {
    const text = line.trim()
    return text !== '' && !text.startsWith('#')
  })
  const first = firstContent === -1 ? undefined : body[firstContent]
  if (first === undefined) return [...body, ...blockLines].join('\n') + '\n'
  if (first.trim() === '[]') {
    return [...body.slice(0, firstContent), ...blockLines, ...body.slice(firstContent + 1)].join('\n') + '\n'
  }
  if (first.trimStart().startsWith('-')) {
    return [...body.slice(0, firstContent), ...blockLines, ...body.slice(firstContent)].join('\n') + '\n'
  }
  return undefined
}

/**
 * Append a managed block to profile patch content without parsing YAML.
 *
 * The block lands after every existing row so its entry keeps ownership of the
 * config keys the row sets over any earlier row for the same entry id. Loadability
 * follows the same rules as {@link insertManagedBlock}, except the block goes after
 * the last entry instead of before the first.
 * @param content - Profile patch text without a managed block.
 * @param block - Managed block text, terminated by one newline.
 * @returns the new patch text, or undefined when appending cannot stay loadable.
 */
export function appendManagedBlock(content: string, block: string): string | undefined {
  const blockLines = block.slice(0, -1).split('\n')
  const lines = content === '' ? [] : content.split('\n')
  const trailingNewline = lines.length > 0 && lines[lines.length - 1] === ''
  const body = trailingNewline ? lines.slice(0, -1) : [...lines]
  const firstContent = body.findIndex((line) => {
    const text = line.trim()
    return text !== '' && !text.startsWith('#')
  })
  const first = firstContent === -1 ? undefined : body[firstContent]
  if (first === undefined) return [...body, ...blockLines].join('\n') + '\n'
  if (first.trim() === '[]') {
    return [...body.slice(0, firstContent), ...blockLines, ...body.slice(firstContent + 1)].join('\n') + '\n'
  }
  if (first.trimStart().startsWith('-')) {
    return [...body, ...blockLines].join('\n') + '\n'
  }
  return undefined
}
