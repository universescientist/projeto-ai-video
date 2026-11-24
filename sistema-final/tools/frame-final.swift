// Extrai um frame quase no fim de um MP4, sem gerar nenhuma imagem por IA.
// swift tools/frame-final.swift entrada.mp4 saida.jpg
import Foundation
import AVFoundation
import AppKit
guard CommandLine.arguments.count == 3 else { fatalError("Uso: frame-final video.mp4 frame.jpg") }
let source = URL(fileURLWithPath: CommandLine.arguments[1])
let output = URL(fileURLWithPath: CommandLine.arguments[2])
let asset = AVURLAsset(url: source)
let seconds = CMTimeGetSeconds(asset.duration)
guard seconds.isFinite && seconds > 0.4 else { fatalError("Vídeo curto/inválido") }
let generator = AVAssetImageGenerator(asset: asset)
generator.appliesPreferredTrackTransform = true
generator.requestedTimeToleranceBefore = .zero
generator.requestedTimeToleranceAfter = .zero
let target = CMTime(seconds: max(0, seconds - 0.3), preferredTimescale: 600)
let frame = try generator.copyCGImage(at: target, actualTime: nil)
let rep = NSBitmapImageRep(cgImage: frame)
guard let bytes = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.92]) else { fatalError("Falha JPG") }
try bytes.write(to: output)
print("FRAME_READY", Int(frame.width), Int(frame.height), String(format:"%.2f",seconds))
