import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type CanvasHTMLAttributes,
} from "react";
import { desenharNitido, type Ajuste } from "../lib/imagemNitida";

// No Linux o WebKitGTK escala imagens com um filtro de baixa qualidade
// (serrilhado, e retículas de mangá virando moiré). Lá, a imagem é reduzida
// pelo próprio app, em etapas e no tamanho exato da tela. Nos outros sistemas
// continua sendo um <img>.
export const USAR_CANVAS =
  typeof navigator !== "undefined" &&
  /Linux/i.test(navigator.userAgent) &&
  !/Android/i.test(navigator.userAgent);

// Carrega a imagem. A anterior continua valendo até a nova ficar pronta,
// para não piscar ao trocar (ex.: da prévia para o original).
function useImagemCarregada(src: string) {
  const [imagem, setImagem] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    let cancelado = false;
    const img = new Image();

    img.decoding = "async";
    img.onload = () => {
      if (!cancelado) setImagem(img);
    };
    img.src = src;

    return () => {
      cancelado = true;
      img.onload = null;
    };
  }, [src]);

  return imagem;
}

type ImagemNitidaProps = {
  src: string;
  alt: string;
  className?: string;
  ajuste?: Ajuste;
  // Para imagens com "largura total e altura automática": a proporção
  // (largura / altura), ou "natural" para usar a da própria imagem
  aspecto?: number | "natural";
  // Chamado quando a imagem terminou de carregar e aparecer
  onLoad?: () => void;
  onDoubleClick?: () => void;
};

function ImagemEmCanvas({
  src,
  alt,
  className = "",
  ajuste = "cover",
  aspecto,
  onLoad,
  onDoubleClick,
}: ImagemNitidaProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imagem = useImagemCarregada(src);
  const [tamanho, setTamanho] = useState({ w: 0, h: 0 });
  const onLoadRef = useRef(onLoad);

  onLoadRef.current = onLoad;

  // Tamanho de layout em px CSS (não muda com animações de escala)
  useEffect(() => {
    const el = canvasRef.current;

    if (!el) return;

    function medir() {
      if (!el) return;

      const w = el.clientWidth;
      const h = el.clientHeight;

      setTamanho((t) => (t.w === w && t.h === h ? t : { w, h }));
    }

    medir();

    const observador = new ResizeObserver(medir);
    observador.observe(el);

    return () => observador.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas || !imagem || tamanho.w <= 0 || tamanho.h <= 0) return;

    const dpr = window.devicePixelRatio || 1;

    desenharNitido(
      canvas,
      imagem,
      Math.max(1, Math.round(tamanho.w * dpr)),
      Math.max(1, Math.round(tamanho.h * dpr)),
      ajuste
    );

    onLoadRef.current?.();
  }, [imagem, tamanho.w, tamanho.h, ajuste]);

  const proporcao =
    aspecto === undefined
      ? undefined
      : aspecto === "natural"
        ? imagem
          ? imagem.naturalWidth / imagem.naturalHeight
          : 1
        : aspecto;

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={alt}
      onDoubleClick={onDoubleClick}
      className={className}
      style={proporcao ? { aspectRatio: String(proporcao) } : undefined}
    />
  );
}

export default function ImagemNitida(props: ImagemNitidaProps) {
  if (!USAR_CANVAS) {
    return (
      <img
        src={props.src}
        alt={props.alt}
        decoding="async"
        onLoad={props.onLoad}
        onDoubleClick={props.onDoubleClick}
        className={props.className}
      />
    );
  }

  return <ImagemEmCanvas {...props} />;
}

// ---------------------------------------------------------------------------
// Versão para o visualizador (zoom e arrastar). O canvas ocupa o mesmo espaço
// que o <img> ocuparia (cabe em 90% da janela, sem passar do tamanho original)
// e é redesenhado em resolução maior quando você dá zoom, para continuar nítido.
// ---------------------------------------------------------------------------

type ImagemAmpliadaProps = Omit<CanvasHTMLAttributes<HTMLCanvasElement>, "src"> & {
  src: string;
  alt: string;
  // Zoom atual do visualizador (1 = ajustado à janela)
  zoom: number;
};

// Limite de lado do canvas, para não estourar a memória com zoom alto
const LADO_MAXIMO = 8192;

export const ImagemAmpliada = forwardRef<HTMLCanvasElement, ImagemAmpliadaProps>(
  function ImagemAmpliada({ src, alt, zoom, style, ...resto }, ref) {
    const interno = useRef<HTMLCanvasElement | null>(null);
    const imagem = useImagemCarregada(src);
    const [janela, setJanela] = useState({
      w: window.innerWidth,
      h: window.innerHeight,
    });
    // O zoom só vira resolução depois que para de mudar, para não redesenhar
    // a cada passo do gesto
    const [zoomAplicado, setZoomAplicado] = useState(1);

    function definirRef(el: HTMLCanvasElement | null) {
      interno.current = el;

      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    }

    useEffect(() => {
      function aoRedimensionar() {
        setJanela({ w: window.innerWidth, h: window.innerHeight });
      }

      window.addEventListener("resize", aoRedimensionar);

      return () => window.removeEventListener("resize", aoRedimensionar);
    }, []);

    useEffect(() => {
      const t = window.setTimeout(() => setZoomAplicado(Math.max(1, zoom)), 200);

      return () => window.clearTimeout(t);
    }, [zoom]);

    const nw = imagem?.naturalWidth ?? 0;
    const nh = imagem?.naturalHeight ?? 0;

    // Mesmo efeito de "max-w-[90vw] max-h-[90vh]" com o tamanho original
    const fit = nw && nh ? Math.min(1, (janela.w * 0.9) / nw, (janela.h * 0.9) / nh) : 1;
    const cssW = Math.round(nw * fit);
    const cssH = Math.round(nh * fit);

    useEffect(() => {
      const canvas = interno.current;

      if (!canvas || !imagem || cssW <= 0 || cssH <= 0) return;

      const fator = (window.devicePixelRatio || 1) * zoomAplicado;
      let pw = cssW * fator;
      let ph = cssH * fator;

      // Não faz sentido passar do tamanho original nem do limite seguro
      const limite = Math.min(1, nw / pw, nh / ph, LADO_MAXIMO / pw, LADO_MAXIMO / ph);

      pw = Math.max(1, Math.round(pw * limite));
      ph = Math.max(1, Math.round(ph * limite));

      desenharNitido(canvas, imagem, pw, ph, "contain");
    }, [imagem, cssW, cssH, zoomAplicado, nw, nh]);

    // Até a imagem carregar não há o que mostrar (o visualizador já avisa)
    if (!imagem) return null;

    return (
      <canvas
        {...resto}
        ref={definirRef}
        role="img"
        aria-label={alt}
        style={{ ...style, width: cssW, height: cssH }}
      />
    );
  }
);
