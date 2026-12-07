#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
生成 PWA 图标（V7：装进桌面 / 离线可用的 PWA）。

标记沿用 index.html 里 favicon 的同一条几何（viewBox 0 0 64 64）：
  - 深色圆角方底 #141413
  - 浅色对话气泡 #f3f3f2（圆角矩形 12,16 → 52,40）
  - 三个深色圆点（24/32/40, y=28, r=2.8）
  - 右下角小尾巴（22,40 → 35,40 → 44,50 → 44,40）

用 PIL 直接画（而不是把 SVG 转位图），是为了：
  - 不依赖 rsvg/inkscape 之类外部工具，谁都能重跑
  - 几何精确可控，输出可复现

产出：
  assets/img/icon-192.png           普通图标（满幅深底，交给系统裁圆角）
  assets/img/icon-512.png           同上，大尺寸（安装弹窗用）
  assets/img/icon-maskable-512.png  maskable：标记缩到中间 72%，留足安全区
  assets/img/apple-touch-icon.png   iOS 主屏图标（180，满幅、不透明）

用法：python3 tools/make-icons.py
"""
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'assets', 'img')

BG = (0x14, 0x14, 0x13, 255)   # #141413
FG = (0xf3, 0xf3, 0xf2, 255)   # #f3f3f2

S = 8  # 超采样倍数，最后缩回去拿干净的抗锯齿边缘


# 标记自身的重心（围住气泡 + 尾巴的框的中心），不是 64×64 视口的中心。
# favicon 里标记就是按视口摆的（重心在 28,33），保持原样；maskable 要把它
# 摆到画布正中心，否则安卓裁圆之后看着偏左上。
GCX, GCY = 28.0, 33.0


def draw_mark(im, draw, size, scale=1.0, center=None):
    """把气泡标记画到画布上。

    画布是 size*S 像素，但标记坐标按 favicon 的 64×64 视口给，
    所以换算系数 k = size*S/64（S 只负责超采样，不负责尺寸）。

    scale=1.0 时按 favicon 原比例；maskable 用 0.72 缩小留安全区。
    center 指定「标记重心应该落在哪」：
      None       → 保持 favicon 原位（等价于 center=(GCX, GCY)）
      (32, 32)   → 移到画布正中心（maskable / iOS 用）
    """
    k = size * S / 64.0
    cx, cy = center if center is not None else (GCX, GCY)

    def P(x, y):
        return ((cx + (x - GCX) * scale) * k, (cy + (y - GCY) * scale) * k)

    # 气泡：圆角矩形 12,16 → 52,40，圆角 10
    x0, y0 = P(12, 16)
    x1, y1 = P(52, 40)
    draw.rounded_rectangle([x0, y0, x1, y1], radius=10 * scale * k, fill=FG)

    # 三个点
    for dot_x in (24, 32, 40):
        dx0, dy0 = P(dot_x - 2.8, 28 - 2.8)
        dx1, dy1 = P(dot_x + 2.8, 28 + 2.8)
        draw.ellipse([dx0, dy0, dx1, dy1], fill=BG)

    # 右下角小尾巴
    draw.polygon([P(22, 40), P(35, 40), P(44, 50), P(44, 40)], fill=FG)


def make(size, path, scale=1.0, center=None, rounded_bg=False):
    canvas = size * S
    im = Image.new('RGBA', (canvas, canvas), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)

    if rounded_bg:
        draw.rounded_rectangle(
            [0, 0, canvas - 1, canvas - 1], radius=size * S * 0.25, fill=BG
        )
    else:
        draw.rectangle([0, 0, canvas, canvas], fill=BG)

    draw_mark(im, draw, size, scale=scale, center=center)
    im = im.resize((size, size), Image.LANCZOS)
    im.save(path, 'PNG', optimize=True)
    print('  写出 %-34s %d×%d  %d 字节' % (os.path.relpath(path, ROOT), size, size, os.path.getsize(path)))


def main():
    os.makedirs(OUT, exist_ok=True)
    print('生成 PWA 图标 →', os.path.relpath(OUT, ROOT))
    # 普通图标：满幅深底 + 原始比例标记（系统自己会裁圆角）
    make(192, os.path.join(OUT, 'icon-192.png'), scale=1.0)
    make(512, os.path.join(OUT, 'icon-512.png'), scale=1.0)
    # maskable：Android 可能裁到中间 80% 的圆内，标记缩到 72% 才不会被切
    make(512, os.path.join(OUT, 'icon-maskable-512.png'), scale=0.72, center=(32, 32))
    # iOS：不接受透明，满幅不透明；iOS 自己会裁圆角
    make(180, os.path.join(OUT, 'apple-touch-icon.png'), scale=1.0)


if __name__ == '__main__':
    main()
