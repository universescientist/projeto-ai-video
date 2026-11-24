// Remove fundo branco de packshot preservando o frasco real e a tipografia original.
import Foundation
import AppKit
import CoreGraphics
let root=URL(fileURLWithPath:CommandLine.arguments[1]),dest=URL(fileURLWithPath:CommandLine.arguments[2])
guard let img=NSImage(contentsOf:root),let cg=img.cgImage(forProposedRect:nil,context:nil,hints:nil) else {fatalError("Imagem inválida")}
let w=cg.width,h=cg.height,stride=w*4
var bytes=[UInt8](repeating:0,count:h*stride)
bytes.withUnsafeMutableBytes { raw in
 guard let ctx=CGContext(data:raw.baseAddress,width:w,height:h,bitsPerComponent:8,bytesPerRow:stride,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else{return}
 ctx.draw(cg,in:CGRect(x:0,y:0,width:w,height:h))
}
for j in 0..<h {
 for i in 0..<w{
  let k=j*stride+i*4
  let r=Int(bytes[k]),g=Int(bytes[k+1]),b=Int(bytes[k+2])
  let minc=min(r,min(g,b))
  let chroma=max(r,max(g,b))-minc
  let neutralGreyMask=(chroma<25 && minc>105) ? max(0,min(1,Double(175-minc)/65)) : 1.0
  let a=Double(max(0,min(255,Int((Double(248-minc)/75)*255*neutralGreyMask))))
  // Branco/cinza claro tornam-se transparentes; produto escuro e dourado preservados.
  bytes[k]=UInt8((Double(r)*a/255).rounded())
  bytes[k+1]=UInt8((Double(g)*a/255).rounded())
  bytes[k+2]=UInt8((Double(b)*a/255).rounded())
  bytes[k+3]=UInt8(a.rounded())
 }
}
let p=bytes.withUnsafeMutableBytes { raw -> CGImage? in
 let ctx=CGContext(data:raw.baseAddress,width:w,height:h,bitsPerComponent:8,bytesPerRow:stride,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)
 return ctx?.makeImage()
}
guard let full=p else{fatalError("Sem imagem")}
let rect=CGRect(x:CGFloat(w)*0.1,y:CGFloat(h)*0.07,width:CGFloat(w)*0.8,height:CGFloat(h)*0.83).integral
guard let cut=full.cropping(to:rect) else{fatalError("Crop")}
let rep=NSBitmapImageRep(cgImage:cut)
guard let png=rep.representation(using:.png,properties:[:]) else{fatalError("PNG")}
try png.write(to:dest)
print("BLEU_CUTOUT_OK",dest.path,"dimensions",cut.width,cut.height,"bytes",png.count)
