// Contas de escala de imagem, separadas para poderem ser testadas sem navegador.

export type Ajuste = "cover" | "contain";

export interface Retangulos {
  // Parte da imagem original que será usada
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  // Onde ela cai dentro do canvas
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

// Mesma lógica de "object-fit: cover" e "contain" do CSS
export function calcularRetangulos(
  imagemW: number,
  imagemH: number,
  canvasW: number,
  canvasH: number,
  ajuste: Ajuste
): Retangulos {
  if (ajuste === "cover") {
    const escala = Math.max(canvasW / imagemW, canvasH / imagemH);
    const sw = canvasW / escala;
    const sh = canvasH / escala;

    return {
      sx: (imagemW - sw) / 2,
      sy: (imagemH - sh) / 2,
      sw,
      sh,
      dx: 0,
      dy: 0,
      dw: canvasW,
      dh: canvasH,
    };
  }

  const escala = Math.min(canvasW / imagemW, canvasH / imagemH);
  const dw = imagemW * escala;
  const dh = imagemH * escala;

  return {
    sx: 0,
    sy: 0,
    sw: imagemW,
    sh: imagemH,
    dx: (canvasW - dw) / 2,
    dy: (canvasH - dh) / 2,
    dw,
    dh,
  };
}

// Quantas reduções pela metade são necessárias até a imagem ficar a menos de
// 2x do tamanho final (a partir daí uma redução direta fica boa)
export function contarEtapas(
  origemW: number,
  origemH: number,
  destinoW: number,
  destinoH: number
): number {
  let etapas = 0;
  let w = origemW;
  let h = origemH;

  while (w / 2 > destinoW && h / 2 > destinoH) {
    w /= 2;
    h /= 2;
    etapas++;
  }

  return etapas;
}

// Desenha a imagem no canvas já no tamanho exato em que será exibida, reduzindo
// em etapas e com a melhor suavização. Assim o navegador não precisa escalar.
export function desenharNitido(
  canvas: HTMLCanvasElement,
  imagem: HTMLImageElement,
  largura: number,
  altura: number,
  ajuste: Ajuste
) {
  const iw = imagem.naturalWidth;
  const ih = imagem.naturalHeight;

  if (!iw || !ih) return;

  canvas.width = largura;
  canvas.height = altura;

  const ctx = canvas.getContext("2d");

  if (!ctx) return;

  const r = calcularRetangulos(iw, ih, largura, altura, ajuste);

  let origem: CanvasImageSource = imagem;
  let { sx, sy, sw, sh } = r;

  while (sw / 2 > r.dw && sh / 2 > r.dh) {
    const etapa = document.createElement("canvas");

    etapa.width = Math.max(1, Math.round(sw / 2));
    etapa.height = Math.max(1, Math.round(sh / 2));

    const c = etapa.getContext("2d");

    if (!c) break;

    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    c.drawImage(origem, sx, sy, sw, sh, 0, 0, etapa.width, etapa.height);

    origem = etapa;
    sx = 0;
    sy = 0;
    sw = etapa.width;
    sh = etapa.height;
  }

  ctx.clearRect(0, 0, largura, altura);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(origem, sx, sy, sw, sh, r.dx, r.dy, r.dw, r.dh);
}
