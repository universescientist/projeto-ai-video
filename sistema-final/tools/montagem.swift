// Junta vários vídeos (com áudio) em sequência num único MP4 vertical, usando só AVFoundation.
// Vídeos de tamanhos/orientações diferentes (ex.: um vídeo do próprio usuário) são ajustados
// para preencher o quadro do primeiro vídeo (corte central, sem barras pretas).
// Uso: montagem [--mudo] <saida.mp4> <cena1> <cena2> ...   (--mudo: o vídeo final sai sem áudio)
import AVFoundation

var a = CommandLine.arguments
let mudo = a.count > 1 && a[1] == "--mudo"
if mudo { a.remove(at: 1) }
guard a.count >= 3 else { FileHandle.standardError.write("uso: montagem [--mudo] saida.mp4 entrada1 ...\n".data(using: .utf8)!); exit(2) }
let output = URL(fileURLWithPath: a[1])
try? FileManager.default.removeItem(at: output)

func orientedSize(_ t: AVAssetTrack) -> CGSize {
  let r = CGRect(origin: .zero, size: t.naturalSize).applying(t.preferredTransform)
  return CGSize(width: abs(r.width), height: abs(r.height))
}

let comp = AVMutableComposition()
guard let vTrack = comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid),
      let aTrack = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { exit(1) }

var cursor = CMTime.zero
var renderSize = CGSize.zero
var instrucoes: [AVMutableVideoCompositionInstruction] = []
var fps: Float = 30

for p in a.dropFirst(2) {
  let asset = AVURLAsset(url: URL(fileURLWithPath: p))
  guard let v = asset.tracks(withMediaType: .video).first else {
    FileHandle.standardError.write("sem vídeo: \(p)\n".data(using: .utf8)!); exit(1)
  }
  let dur = v.timeRange.duration
  if renderSize == .zero {
    renderSize = orientedSize(v)
    if renderSize.width > renderSize.height { renderSize = CGSize(width: 1080, height: 1920) } // sempre vertical
    fps = max(24, v.nominalFrameRate)
  }
  try! vTrack.insertTimeRange(CMTimeRange(start: v.timeRange.start, duration: dur), of: v, at: cursor)
  if !mudo, let au = asset.tracks(withMediaType: .audio).first {
    let aDur = CMTimeMinimum(au.timeRange.duration, dur)
    try? aTrack.insertTimeRange(CMTimeRange(start: au.timeRange.start, duration: aDur), of: au, at: cursor)
  }
  // Escala para preencher o quadro final (aspect fill), centralizado.
  let tam = orientedSize(v)
  let escala = max(renderSize.width / tam.width, renderSize.height / tam.height)
  let dx = (renderSize.width - tam.width * escala) / 2, dy = (renderSize.height - tam.height * escala) / 2
  var t = v.preferredTransform
  let r = CGRect(origin: .zero, size: v.naturalSize).applying(t)
  t = t.concatenating(CGAffineTransform(translationX: -r.minX, y: -r.minY))
  t = t.concatenating(CGAffineTransform(scaleX: escala, y: escala)).concatenating(CGAffineTransform(translationX: dx, y: dy))
  let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: vTrack)
  layer.setTransform(t, at: cursor)
  let ins = AVMutableVideoCompositionInstruction()
  ins.timeRange = CMTimeRange(start: cursor, duration: dur)
  ins.layerInstructions = [layer]
  instrucoes.append(ins)
  cursor = CMTimeAdd(cursor, dur)
}

// Faixa de áudio vazia faz a exportação falhar: remove quando não há áudio.
if mudo || aTrack.segments.isEmpty { comp.removeTrack(aTrack) }

let vc = AVMutableVideoComposition()
vc.renderSize = CGSize(width: round(renderSize.width / 2) * 2, height: round(renderSize.height / 2) * 2)
vc.frameDuration = CMTime(value: 1, timescale: CMTimeScale(fps.rounded()))
vc.instructions = instrucoes

guard let exp = AVAssetExportSession(asset: comp, presetName: AVAssetExportPresetHighestQuality) else { exit(1) }
exp.outputURL = output
exp.outputFileType = .mp4
exp.videoComposition = vc
let sem = DispatchSemaphore(value: 0)
exp.exportAsynchronously { sem.signal() }
sem.wait()
if exp.status != .completed {
  FileHandle.standardError.write("falha: \(exp.error?.localizedDescription ?? "desconhecida")\n".data(using: .utf8)!); exit(1)
}
