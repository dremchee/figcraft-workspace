export interface Camera {
  cx: number
  cy: number
  zoom: number
}
export interface View extends Camera {
  vw: number
  vh: number
}
export type RenderMessage =
  | { type: 'init'; canvas: OffscreenCanvas; images: MessagePort }
  | { type: 'frame'; id: number; view: View; bounds?: View; frame: ImageBitmap; overview?: boolean }
  | { type: 'image'; id: number; view: View; data: string }
  | { type: 'move'; camera: Camera; density: number; width: number; height: number }
export type ViewerSource = { link: string } | { file: File; page?: string }
export interface ViewerInfo {
  nodes: number
  pages: number
  page: string
  names: string[]
  active: number
}
