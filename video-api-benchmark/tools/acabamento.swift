// Acabamento "cara de celular" usando só frameworks nativos do macOS (sem ffmpeg).
// Uso: acabamento <entrada.mp4> <saida.mp4> <suavizar_sigma> <granulado>
// - suavizar: tira o excesso de microdetalhe "hiper-real" da pele de IA (como o processamento do celular faz)
// - granulado: ruído de sensor que muda a cada quadro (vídeo de IA costuma ser limpo demais)
import AVFoundation
import CoreImage

let a = CommandLine.arguments
guard a.count >= 5, let sigma = Double(a[3]), let grain = Double(a[4]) else {
  FileHandle.standardError.write("uso: acabamento entrada saida sigma granulado\n".data(using: .utf8)!); exit(2)
}
let input = URL(fileURLWithPath: a[1]), output = URL(fileURLWithPath: a[2])
try? FileManager.default.removeItem(at: output)

let asset = AVURLAsset(url: input)
let noiseBase = CIFilter(name: "CIRandomGenerator")!.outputImage!
let k = CGFloat(grain)

let comp = AVMutableVideoComposition(asset: asset) { req in
  let src = req.sourceImage
  let extent = src.extent
  var img = src.clampedToExtent()
  if sigma > 0 { img = img.applyingGaussianBlur(sigma: sigma) }
  if k > 0 {
    // Grão de filme: ruído cinza centrado em 0,5 misturado em "soft light" (0,5 = sem alteração).
    // Posição diferente a cada quadro para o grão "viver" como ruído de sensor.
    let t = req.compositionTime.seconds
    let dx = CGFloat(Int(t * 9973) % 4000), dy = CGFloat(Int(t * 7919) % 4000)
    // Grão um pouco maior que 1 pixel e levemente desfocado: parece sensor e sobrevive à compressão.
    let noise = noiseBase.transformed(by: CGAffineTransform(translationX: -dx, y: -dy).scaledBy(x: 1.6, y: 1.6))
      .applyingGaussianBlur(sigma: 0.6)
      .applyingFilter("CIColorMatrix", parameters: [
        "inputRVector": CIVector(x: 0, y: k, z: 0, w: 0),
        "inputGVector": CIVector(x: 0, y: k, z: 0, w: 0),
        "inputBVector": CIVector(x: 0, y: k, z: 0, w: 0),
        "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 0),
        "inputBiasVector": CIVector(x: 0.5 - k / 2, y: 0.5 - k / 2, z: 0.5 - k / 2, w: 1)
      ])
    img = noise.applyingFilter("CISoftLightBlendMode", parameters: [kCIInputBackgroundImageKey: img])
  }
  req.finish(with: img.cropped(to: extent), context: nil)
}

guard let exp = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetHighestQuality) else {
  FileHandle.standardError.write("não foi possível criar exportação\n".data(using: .utf8)!); exit(1)
}
exp.outputURL = output
exp.outputFileType = .mp4
exp.videoComposition = comp
let sem = DispatchSemaphore(value: 0)
exp.exportAsynchronously { sem.signal() }
sem.wait()
if exp.status != .completed {
  FileHandle.standardError.write("falha: \(exp.error?.localizedDescription ?? "desconhecida")\n".data(using: .utf8)!); exit(1)
}
