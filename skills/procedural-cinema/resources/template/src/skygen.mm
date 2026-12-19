#import <Metal/Metal.h>
#import <Foundation/Foundation.h>
#include <simd/simd.h>
#include <cmath>
#include <vector>
#include <cstdio>
#include <cstdlib>
#include <string>

struct U {
  simd_float3 sun;
  uint32_t W, H, y0, spp;
  float elMin, elMax, cov, turbidity;
};

int main(int argc, char** argv) { @autoreleasepool {
  // Usage: skygen [width=2048] [spp=2] [out=data/sky.raw] [sun_az=2.0] [sun_el=10.5] [cloud_cov=1.0] [turbidity=1.0] [shader=src/sky.metal]
  uint32_t W   = argc > 1 ? atoi(argv[1]) : 2048;
  uint32_t spp = argc > 2 ? atoi(argv[2]) : 2;
  const char* out = argc > 3 ? argv[3] : "data/sky.raw";
  float az     = argc > 4 ? atof(argv[4]) : 2.0f;
  float el     = argc > 5 ? atof(argv[5]) : 10.5f;
  float cov    = argc > 6 ? atof(argv[6]) : 1.0f;
  float turb   = argc > 7 ? atof(argv[7]) : 1.0f;
  const char* shader = argc > 8 ? argv[8] : "src/sky.metal";

  U u; memset(&u, 0, sizeof u);
  float azr = az * M_PI / 180.0f, elr = el * M_PI / 180.0f;
  u.sun = simd_make_float3(sinf(azr)*cosf(elr), cosf(azr)*cosf(elr), sinf(elr));
  u.elMin = -1.5f * M_PI / 180.0f;
  u.elMax = 90.0f * M_PI / 180.0f;
  u.W = W;
  u.H = std::max<uint32_t>(16, (uint32_t)(W * (91.5 / 360.0)));
  u.spp = spp;
  u.cov = cov;
  u.turbidity = turb;

  id<MTLDevice> dev = MTLCreateSystemDefaultDevice();
  if (!dev) { fprintf(stderr, "No Metal device available\n"); return 1; }
  NSError* e = nil;
  id<MTLCommandQueue> q = [dev newCommandQueue];
  NSString* src = [NSString stringWithContentsOfFile:[NSString stringWithUTF8String:shader] encoding:NSUTF8StringEncoding error:&e];
  if (!src) { NSLog(@"Failed to read %s: %@", shader, e); return 1; }
  id<MTLLibrary> lib = [dev newLibraryWithSource:src options:nil error:&e];
  if (!lib) { NSLog(@"Shader compile error: %@", e); return 1; }

  auto P = [&](NSString* n) {
    id<MTLComputePipelineState> p = [dev newComputePipelineStateWithFunction:[lib newFunctionWithName:n] error:&e];
    if (!p) NSLog(@"Pipeline error %@: %@", n, e);
    return p;
  };
  auto tex2 = [&](int w, int h, MTLPixelFormat f) {
    MTLTextureDescriptor* d = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:f width:w height:h mipmapped:NO];
    d.usage = MTLTextureUsageShaderRead | MTLTextureUsageShaderWrite;
    d.storageMode = MTLStorageModeShared;
    return [dev newTextureWithDescriptor:d];
  };

  id<MTLTexture> T  = tex2(512, 128, MTLPixelFormatRGBA32Float);
  id<MTLTexture> MS = tex2(64, 64, MTLPixelFormatRGBA32Float);
  id<MTLTexture> O  = tex2(u.W, u.H, MTLPixelFormatRGBA16Float);
  MTLTextureDescriptor* d3 = [MTLTextureDescriptor new];
  d3.textureType = MTLTextureType3D;
  d3.pixelFormat = MTLPixelFormatRGBA8Unorm;
  d3.width = d3.height = d3.depth = 192;
  d3.usage = MTLTextureUsageShaderRead | MTLTextureUsageShaderWrite;
  d3.storageMode = MTLStorageModePrivate;
  id<MTLTexture> N = [dev newTextureWithDescriptor:d3];

  {
    id<MTLCommandBuffer> cb = [q commandBuffer];
    id<MTLComputeCommandEncoder> c = [cb computeCommandEncoder];
    [c setComputePipelineState:P(@"k_trans")];
    [c setTexture:T atIndex:0];
    [c setBytes:&u length:sizeof u atIndex:0];
    [c dispatchThreads:MTLSizeMake(512, 128, 1) threadsPerThreadgroup:MTLSizeMake(8, 8, 1)];
    [c setComputePipelineState:P(@"k_ms")];
    [c setTexture:MS atIndex:0];
    [c setTexture:T atIndex:1];
    [c setBytes:&u length:sizeof u atIndex:0];
    [c dispatchThreads:MTLSizeMake(64, 64, 1) threadsPerThreadgroup:MTLSizeMake(8, 8, 1)];
    [c setComputePipelineState:P(@"k_n3")];
    [c setTexture:N atIndex:0];
    [c dispatchThreads:MTLSizeMake(192, 192, 192) threadsPerThreadgroup:MTLSizeMake(4, 4, 4)];
    [c endEncoding]; [cb commit]; [cb waitUntilCompleted];
    if (cb.error) { NSLog(@"LUT error: %@", cb.error); return 1; }
  }

  id<MTLBuffer> sb = [dev newBufferWithLength:16 options:MTLResourceStorageModeShared];
  {
    id<MTLCommandBuffer> cb = [q commandBuffer];
    id<MTLComputeCommandEncoder> c = [cb computeCommandEncoder];
    [c setComputePipelineState:P(@"k_sun")];
    [c setTexture:T atIndex:0];
    [c setBytes:&u length:sizeof u atIndex:0];
    [c setBuffer:sb offset:0 atIndex:1];
    [c dispatchThreads:MTLSizeMake(1, 1, 1) threadsPerThreadgroup:MTLSizeMake(1, 1, 1)];
    [c endEncoding]; [cb commit]; [cb waitUntilCompleted];
  }
  float* sc = (float*)sb.contents;
  printf("sunE %.3f %.3f %.3f (az=%.1f el=%.1f cov=%.2f turb=%.2f)\n", sc[0], sc[1], sc[2], az, el, cov, turb);

  id<MTLComputePipelineState> ps = P(@"k_sky");
  const uint32_t TH = 16;
  CFAbsoluteTime t0 = CFAbsoluteTimeGetCurrent();
  for (uint32_t y = 0; y < u.H; y += TH) {
    u.y0 = y;
    id<MTLCommandBuffer> cb = [q commandBuffer];
    id<MTLComputeCommandEncoder> c = [cb computeCommandEncoder];
    [c setComputePipelineState:ps];
    [c setTexture:O atIndex:0]; [c setTexture:T atIndex:1]; [c setTexture:MS atIndex:2]; [c setTexture:N atIndex:3];
    [c setBytes:&u length:sizeof u atIndex:0];
    [c dispatchThreads:MTLSizeMake(u.W, TH, 1) threadsPerThreadgroup:MTLSizeMake(8, 8, 1)];
    [c endEncoding]; [cb commit]; [cb waitUntilCompleted];
    if (cb.error) { NSLog(@"Sky error: %@", cb.error); return 1; }
  }
  printf("sky %ux%u spp=%u %.1fs -> %s\n", u.W, u.H, u.spp, CFAbsoluteTimeGetCurrent() - t0, out);

  std::vector<uint16_t> px((size_t)u.W * u.H * 4);
  [O getBytes:px.data() bytesPerRow:u.W * 8 fromRegion:MTLRegionMake2D(0, 0, u.W, u.H) mipmapLevel:0];
  FILE* f = fopen(out, "wb");
  if (!f) { fprintf(stderr, "Cannot open %s for writing\n", out); return 1; }
  uint32_t hd[2] = { u.W, u.H };
  float hs[6] = { u.sun.x, u.sun.y, u.sun.z, sc[0], sc[1], sc[2] };
  float he[2] = { u.elMin, u.elMax };
  fwrite(hd, 4, 2, f); fwrite(hs, 4, 6, f); fwrite(he, 4, 2, f);
  fwrite(px.data(), 2, px.size(), f);
  fclose(f);
} return 0; }
