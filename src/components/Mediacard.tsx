import { memo, useEffect, useRef, useState } from "react";
import type { Media } from "./types/media";
import { obterArquivoCacheado, obterCacheSincrono } from "../lib/cache";
import { FaCheck, FaPlay } from "react-icons/fa";
import { formatarDuracao } from "../lib/duracao";
import { useVideoComFallback } from "../lib/useVideoComFallback";
import ImagemNitida from "./ImagemNitida";
// Originais de até este tamanho são baixados em segundo plano
// quando o mouse fica sobre o card, para abrirem rápido ao clicar.
const LIMITE_PREFETCH_BYTES = 10 * 1024 * 1024;
// Atraso maior evita disparar downloads só de passar o mouse pelo grid.
const ATRASO_PREFETCH_MS = 450;
// Vídeos de até este tamanho tocam (mudos) na miniatura ao passar o mouse.
// O arquivo vai para o cache local, então da segunda vez é instantâneo.
const LIMITE_PREVIEW_BYTES = 40 * 1024 * 1024;

interface MediaCardProps {
    media: Media;
    onSelectMedia: (media: Media, e: React.MouseEvent) => void;
    onContextMenu: (media: Media, x: number, y: number) => void;
    selected: boolean;
    onOpen: (media: Media) => void;
    // Posição e tamanho dentro da grade virtualizada (em px)
    left: number;
    top: number;
    width: number;
    height: number;
}

// O Mediagrid só monta os cards que estão perto da tela, então o card
// carrega a miniatura ao montar e a libera ao desmontar.
function MediaCard({
    media,
    onSelectMedia,
    onContextMenu,
    selected,
    onOpen,
    left,
    top,
    width,
    height,
}: MediaCardProps) {
    const prefetchRef = useRef<number | null>(null);
    const emHoverRef = useRef(false);
    const [previewSrc, setPreviewSrc] = useState<string | null>(null);
    const [previewTocando, setPreviewTocando] = useState(false);
    // Se o sistema recusar a URL do arquivo, o preview toca por um blob
    const { fonte: fontePreview, aoErro: aoErroPreview } = useVideoComFallback({
        chave: previewSrc ? media.r2Key : undefined,
        src: previewSrc ?? undefined,
        mimeType: media.mimeType,
        tamanho: media.size,
        limite: LIMITE_PREVIEW_BYTES,
    });
    const chave = media.thumbnailR2Key;
    const eVideo = media.mimeType?.startsWith("video/");

    // Se a miniatura já foi baixada nesta sessão, aparece sem esperar nada
    const [imagem, setImagem] = useState(
        () => media.thumbnailSrc || obterCacheSincrono(chave) || ""
    );
    const [pronta, setPronta] = useState(
        () => !media.thumbnailSrc && Boolean(obterCacheSincrono(chave))
    );

    useEffect(() => {
        if (media.thumbnailSrc) {
            setImagem(media.thumbnailSrc);
            return;
        }

        if (!chave) return;

        const jaBaixada = obterCacheSincrono(chave);

        if (jaBaixada) {
            setImagem(jaBaixada);
            return;
        }

        // Se o card sair da tela antes do download começar, ele sai da fila
        const controle = new AbortController();

        obterArquivoCacheado(chave, { sinal: controle.signal })
            .then((src) => {
                if (!controle.signal.aborted) setImagem(src);
            })
            .catch((erro) => {
                if (!controle.signal.aborted) {
                    console.error("Erro ao carregar miniatura:", erro);
                }
            });

        return () => controle.abort();
    }, [chave, media.thumbnailSrc]);

    useEffect(() => {
        return () => {
            if (prefetchRef.current !== null) {
                window.clearTimeout(prefetchRef.current);
            }
        };
    }, []);

    function iniciarPrefetch() {
        emHoverRef.current = true;

        if (eVideo) {
            if (media.size > LIMITE_PREVIEW_BYTES) return;

            prefetchRef.current = window.setTimeout(() => {
                const pronto = media.src || obterCacheSincrono(media.r2Key);

                if (pronto) {
                    setPreviewSrc(pronto);
                    return;
                }

                obterArquivoCacheado(media.r2Key, { segundoPlano: true })
                    .then((src) => {
                        // O mouse pode ter saído enquanto baixava
                        if (emHoverRef.current) setPreviewSrc(src);
                    })
                    .catch(() => {});
            }, ATRASO_PREFETCH_MS);

            return;
        }

        if (media.src || media.size > LIMITE_PREFETCH_BYTES) return;

        prefetchRef.current = window.setTimeout(() => {
            obterArquivoCacheado(media.r2Key, { segundoPlano: true }).catch(
                () => {}
            );
        }, ATRASO_PREFETCH_MS);
    }

    function cancelarPrefetch() {
        emHoverRef.current = false;
        // Desmonta o <video> ao sair, para liberar decodificador e memória
        setPreviewSrc(null);
        setPreviewTocando(false);

        if (prefetchRef.current !== null) {
            window.clearTimeout(prefetchRef.current);
            prefetchRef.current = null;
        }
    }

    return (
        <div
            className={`absolute cursor-pointer overflow-hidden rounded-lg bg-card transition duration-150 ${
                selected
                    ? "outline outline-4 outline-offset-2 outline-botao-claro"
                    : "hover:brightness-110"
            }`}
            style={{ left, top, width, height }}
            onClick={(e) => onSelectMedia(media, e)}
            onDoubleClick={() => onOpen(media)}
            onMouseEnter={iniciarPrefetch}
            onMouseLeave={cancelarPrefetch}
            data-media-card
            data-media-id={media.id}
            onContextMenu={(e) => {
                e.preventDefault();
                onContextMenu(media, e.clientX, e.clientY);
            }}
        >
            {imagem && (
                <ImagemNitida
                    src={imagem}
                    alt={media.name}
                    onLoad={() => setPronta(true)}
                    className={`h-full w-full object-cover transition-opacity duration-300 ${
                        pronta ? "opacity-100" : "opacity-0"
                    }`}
                />
            )}

            {previewSrc && (
                <video
                    src={fontePreview}
                    onError={aoErroPreview}
                    muted
                    loop
                    autoPlay
                    playsInline
                    onPlaying={() => setPreviewTocando(true)}
                    className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
                        previewTocando ? "opacity-100" : "opacity-0"
                    }`}
                />
            )}

            {!pronta && (
                <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0 animate-shimmer bg-gradient-to-r from-transparent via-white/15 to-transparent bg-[length:200%_100%]"
                />
            )}

            {selected && (
                <span className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-botao-claro text-fundo shadow">
                    <FaCheck className="h-3 w-3" />
                </span>
            )}
            {eVideo && (
                <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-xs font-semibold text-white">
                    <FaPlay className="h-2.5 w-2.5" />
                    {media.durationSeconds != null && formatarDuracao(media.durationSeconds)}
                </span>
            )}
        </div>
    );
}

export default memo(MediaCard);
