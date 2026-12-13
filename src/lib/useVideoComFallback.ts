import { useCallback, useEffect, useState, type SyntheticEvent } from "react";
import { adquirirBlob } from "./blobCache";

// Até 1,5 GB: no plano B o arquivo inteiro vai para a memória
const LIMITE_PADRAO_BYTES = 1.5 * 1024 * 1024 * 1024;

// Se o sistema já recusou uma URL "asset://" de vídeo (código 4, comum no
// WebKitGTK do Linux), os próximos vídeos já vão direto pelo blob, sem
// passar pelo erro de novo.
let assetRecusado = false;

export function marcarAssetRecusado() {
  assetRecusado = true;
}

const NOMES_DE_ERRO: Record<number, string> = {
  1: "interrompido",
  2: "erro de rede ou de acesso ao arquivo",
  3: "falha ao decodificar",
  4: "formato ou origem não suportados",
};

type Opcoes = {
  // Chave do arquivo no cache (r2Key). Sem ela não há plano B.
  chave?: string;
  // URL que o player tentaria usar normalmente (asset://...)
  src?: string;
  mimeType?: string | null;
  tamanho?: number;
  limite?: number;
};

// Devolve a fonte que o <video> deve usar. Começa com a URL normal e, se o
// navegador recusar (código 4), troca sozinho por um blob lido do cache.
export function useVideoComFallback({
  chave,
  src,
  mimeType,
  tamanho = 0,
  limite = LIMITE_PADRAO_BYTES,
}: Opcoes) {
  const [usarBlob, setUsarBlob] = useState(
    () => assetRecusado && Boolean(chave && src)
  );
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);

  // Trocou de vídeo: recomeça pela URL normal (ou direto pelo blob)
  useEffect(() => {
    setUsarBlob(assetRecusado && Boolean(chave && src));
    setBlobUrl(null);
    setFalha(null);
  }, [chave, src]);

  useEffect(() => {
    if (!usarBlob || !chave) return;

    if (tamanho > limite) {
      setFalha("arquivo grande demais para o plano B");
      return;
    }

    let cancelado = false;
    let liberar: (() => void) | null = null;

    setPreparando(true);

    adquirirBlob(chave, mimeType || "video/mp4")
      .then((blob) => {
        // Saiu da tela antes de ficar pronto: devolve o blob sem usar
        if (cancelado) {
          blob.liberar();
          return;
        }

        liberar = blob.liberar;
        setBlobUrl(blob.url);
      })
      .catch((erro) => {
        if (cancelado) return;

        console.error("Plano B do vídeo falhou:", erro);
        setFalha(
          `plano B falhou: ${erro instanceof Error ? erro.message : String(erro)}`
        );
      })
      .finally(() => {
        if (!cancelado) setPreparando(false);
      });

    return () => {
      cancelado = true;
      liberar?.();
    };
  }, [usarBlob, chave, mimeType, tamanho, limite]);

  const aoErro = useCallback(
    (e: SyntheticEvent<HTMLVideoElement>) => {
      const erro = e.currentTarget.error;

      if (erro?.code === 4 && !usarBlob && src && chave) {
        marcarAssetRecusado();
        setUsarBlob(true);
        return;
      }

      if (erro) {
        setFalha(
          `código ${erro.code} (${NOMES_DE_ERRO[erro.code] ?? "desconhecido"})`
        );
      }
    },
    [usarBlob, src, chave]
  );

  return {
    // Enquanto o blob não fica pronto, não há fonte
    fonte: usarBlob ? (blobUrl ?? undefined) : src,
    aoErro,
    preparando,
    falha,
  };
}
