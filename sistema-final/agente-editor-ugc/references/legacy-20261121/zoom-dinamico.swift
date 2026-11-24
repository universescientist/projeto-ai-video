// Zoom contextual sobre o celular, preservando vídeo, áudio e duração.
// Uso: swift tools/zoom-dinamico.swift entrada.mp4 saida.mp4
import Foundation
import AVFoundation
import CoreImage
import CoreGraphics

guard CommandLine.arguments.count == 3 else { fatalError("Uso: zoom-dinamico.swift entrada.mp4 saida.mp4") }
let original = URL(fileURLWithPath: CommandLine.arguments[1])
let destino = URL(fileURLWithPath: CommandLine.arguments[2])
if FileManager.default.fileExists(atPath: destino.path) {
  try FileManager.default.removeItem(at: destino)
}
let asset = AVURLAsset(url: original)
guard let track = asset.tracks(withMediaType: .video).first else { fatalError("Sem faixa de vídeo") }
let duration = CMTimeGetSeconds(asset.duration)
guard duration > 6.5 && duration < 10 else { fatalError("Duração inesperada: \(duration)") }

struct Frame {
  let t: Double
  let zoom: Double
  let x: Double // foco horizontal (coordenadas da fonte, 0...1)
  let y: Double // foco vertical a partir do topo (0...1)
}

let pontos: [Frame] = [
  Frame(t: 0.00, zoom: 1.00, x: 0.50, y: 0.50),
  Frame(t: 1.12, zoom: 1.00, x: 0.50, y: 0.50),
  Frame(t: 1.52, zoom: 1.18, x: 0.43, y: 0.55),
  Frame(t: 1.93, zoom: 1.77, x: 0.29, y: 0.59),
  Frame(t: 2.27, zoom: 1.88, x: 0.26, y: 0.60),
  Frame(t: 3.20, zoom: 1.86, x: 0.26, y: 0.60),
  Frame(t: 3.58, zoom: 1.65, x: 0.31, y: 0.56),
  Frame(t: 4.08, zoom: 1.00, x: 0.50, y: 0.50),
  Frame(t: 5.80, zoom: 1.00, x: 0.50, y: 0.50),
  Frame(t: 6.25, zoom: 1.08, x: 0.52, y: 0.50),
  Frame(t: 7.04, zoom: 1.02, x: 0.50, y: 0.50)
]

func estado(_ t: Double) -> Frame {
  if t <= pontos[0].t { return pontos[0] }
  for i in 0..<(pontos.count - 1) {
    let a = pontos[i], b = pontos[i+1]
    if t <= b.t {
      let v = max(0, min(1, (t-a.t)/(b.t-a.t)))
      let smooth = v*v*(3-2*v)  // suaviza as transições
      return Frame(t: t, zoom: a.zoom+(b.zoom-a.zoom)*smooth,
        x:a.x+(b.x-a.x)*smooth, y:a.y+(b.y-a.y)*smooth)
    }
  }
  return pontos[pontos.count-1]
}

let composition = AVMutableVideoComposition(asset: asset, applyingCIFiltersWithHandler: { request in
  let src=request.sourceImage
  let w=src.extent.width, h=src.extent.height
  let f=estado(CMTimeGetSeconds(request.compositionTime))
  let z=CGFloat(f.zoom)
  let halfW=w/(2*z), halfH=h/(2*z)
  let cx=max(halfW, min(w-halfW, CGFloat(f.x)*w))
  let cy=max(halfH, min(h-halfH, (1-CGFloat(f.y))*h))
  let tx=w/2-z*cx
  let ty=h/2-z*cy
  let normalized=src.transformed(by: CGAffineTransform(translationX: -src.extent.minX, y: -src.extent.minY))
  let affine=CGAffineTransform(a:z,b:0,c:0,d:z,tx:tx,ty:ty)
  let edited=normalized.transformed(by:affine).cropped(to:CGRect(x:0,y:0,width:w,height:h))
  request.finish(with:edited,context:nil)
})
composition.frameDuration=CMTime(value:1,timescale:24)

guard let export = AVAssetExportSession(asset:asset,presetName:AVAssetExportPresetHighestQuality) else {
  fatalError("Não foi possível iniciar exportação")
}
export.outputURL = destino
export.outputFileType = .mp4
export.videoComposition = composition
export.shouldOptimizeForNetworkUse = true
let done = DispatchSemaphore(value:0)
export.exportAsynchronously { done.signal() }
let result = done.wait(timeout:.now()+120)
guard result == .success, export.status == .completed else {
  let detail=export.error?.localizedDescription ?? "timeout"
  fatalError("Exportação falhou: "+detail)
}
let attrs=try FileManager.default.attributesOfItem(atPath:destino.path)
print("ZOOM_EXPORT_OK",destino.path,"bytes",attrs[.size] ?? -1,"duration",duration)
