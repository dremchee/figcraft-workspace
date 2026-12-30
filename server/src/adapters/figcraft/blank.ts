import { zipSync } from 'fflate'

// FigCraft 0.21, crates/doc (Document and NodeKind::Page). Leave optional
// page appearance, resources and prototype settings to the native reader.
export function buildBlankFigcraftArchive(title: string) {
  const page = { type: 'page', name: 'Page 1', id: 1, width: 0, height: 0 }
  const document = JSON.stringify({
    format: 'figcraft',
    version: 1,
    name: title,
    nodes: { [page.id]: page },
    pages: [page.id],
    current_page: page.id,
    next_id: page.id + 1,
  })
  return zipSync({ 'document.json': Buffer.from(document) })
}
