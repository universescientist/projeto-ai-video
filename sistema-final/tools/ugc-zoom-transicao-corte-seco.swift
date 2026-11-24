// Edição UGC local sem IA: zoom 20% na junção (3 s combinados) e zoom seco no celular.
// Uso: swift tools/ugc-zoom-transicao-corte-seco.swift entrada.mp4 saida.mp4 hook|demo
import Foundation
import AVFoundation
import CoreImage
import CoreGraphics

guard CommandLine.arguments.count == 4 else {
  fatalError("Uso: entrada.mp4 saida.mp4 hook|demo")
}
let input=URL(fileURLWithPath:CommandLine.arguments[1])
let output=URL(fileURLWithPath:CommandLine.arguments[2])
let mode=CommandLine.arguments[3]
guard mode=="hook" || mode=="demo" else { fatalError("Modo inválido") }
let asset=AVURLAsset(url:input)
guard let videoTrack=asset.tracks(withMediaType:.video).first else { fatalError("Sem faixa de vídeo") }
let duration=CMTimeGetSeconds(asset.duration)
guard duration>=6.8 && duration<=7.4 else { fatalError("Duração inesperada: \(duration)") }
if FileManager.default.fileExists(atPath:output.path) { try FileManager.default.removeItem(at:output) }

struct Shot { let zoom:CGFloat;let fx:CGFloat;let fy:CGFloat } // fx/fy centro do enquadramento; fy 0 = topo
func ease(_ x:Double)->CGFloat {
 let v=max(0,min(1,x))
 return CGFloat(v*v*(3-2*v))
}
func shot(_ time:Double)->Shot {
 if mode=="hook" {
  // Aproxima 20% pouco antes da transição; últimos 1,5 s em 1.2x.
  let steadyStart=duration-1.50
  let zoom:CGFloat=time<steadyStart-0.18 ? 1.0 :
     time<steadyStart ? 1+0.2*ease((time-(steadyStart-0.18))/0.18) : 1.2
  return Shot(zoom:zoom,fx:0.50,fy:0.49)
 }
 // A transição recebe zoom apenas no Vídeo 2: Hook permanece original, sem alterações.
 if time<1.92 { return Shot(zoom:1.20,fx:0.50,fy:0.49) }
 // Corte seco direto ao aplicativo, sem zoom-in/zoom-out.
 if time<3.70 { return Shot(zoom:1.90,fx:0.27,fy:0.60) }
 return Shot(zoom:1.0,fx:0.50,fy:0.50)
}

let composition=AVMutableVideoComposition(asset:asset,applyingCIFiltersWithHandler:{ request in
 let src=request.sourceImage
 let bounds=src.extent
 let s=shot(CMTimeGetSeconds(request.compositionTime))
 let w=bounds.width,h=bounds.height,z=s.zoom
 let halfW=w/(2*z),halfH=h/(2*z)
 let fx=max(halfW,min(w-halfW,s.fx*w))
 let fy=max(halfH,min(h-halfH,(1-s.fy)*h))
 let normalized=src.transformed(by:CGAffineTransform(translationX:-bounds.minX,y:-bounds.minY))
 let transform=CGAffineTransform(a:z,b:0,c:0,d:z,tx:w/2-z*fx,ty:h/2-z*fy)
 let edited=normalized.transformed(by:transform).cropped(to:CGRect(x:0,y:0,width:w,height:h))
 request.finish(with:edited,context:nil)
})
composition.frameDuration=CMTime(value:1,timescale:24)
guard let export=AVAssetExportSession(asset:asset,presetName:AVAssetExportPresetHighestQuality) else {
 fatalError("Falha na preparação da exportação")
}
export.outputURL=output
export.outputFileType = .mp4
export.videoComposition=composition
export.shouldOptimizeForNetworkUse=true
let completed=DispatchSemaphore(value:0)
export.exportAsynchronously{completed.signal()}
guard completed.wait(timeout: .now() + 120) == .success && export.status == .completed else {
 fatalError("Erro na exportação: "+(export.error?.localizedDescription ?? "tempo esgotado"))
}
let size=(try FileManager.default.attributesOfItem(atPath:output.path))[.size] ?? -1
print("EXPORT_OK",mode,output.lastPathComponent,"bytes",size,"duration",duration)
