// Mostra a duração (segundos), largura e altura de um vídeo. Uso: duracao <arquivo>
import AVFoundation
let asset = AVURLAsset(url: URL(fileURLWithPath: CommandLine.arguments[1]))
let d = CMTimeGetSeconds(asset.duration)
var w = 0.0, h = 0.0
if let v = asset.tracks(withMediaType: .video).first {
  let r = CGRect(origin: .zero, size: v.naturalSize).applying(v.preferredTransform)
  w = abs(r.width); h = abs(r.height)
}
print("\(d) \(Int(w)) \(Int(h))")
