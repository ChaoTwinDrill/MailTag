import { useEffect, useMemo, useRef, useState } from "react";
import type { Media } from "./types/media";
import type { tags } from "./types/tag";
import TagEditor from "./TagEditor";
import TagChip from "./TagChip";
import type { Book } from "./types/book";
import { tagCorresponde } from "../lib/tags";
import { FaRegStar, FaStar, FaTimes } from "react-icons/fa";
import { alternarFavorita, useTagPrefs } from "../lib/tagPrefs";
import { useEstavel } from "../lib/useEstavel";

type TagManagerProps = {
  aberto: boolean;
  allTags: tags[];
  medias: Media[];
  onChangeAutoTags: (tagId: string, ids: string[]) => void | Promise<void>;
  onCreateCategory: (nome: string, categoriaId?: string | null) => Promise<tags | null>;
  categoriaPadraoId: string | null;
  onChangeCategoriaPadrao: (id: string | null) => void;

  // Abre o gerenciador já com esta tag selecionada para editar (tag recém-criada)
  editarTagId?: string | null;
  onClose: () => void;
  onCustomizeTag: (
    tagId: string,
    nome: string,
    cor: string | null,
    corTexto: string | null,
    temBorda: boolean,
    corBorda: string | null,
    parentTagId: string | null,
    prioridade: number | null
  ) => void;
  onDeleteTag: (tagId: string) => void | Promise<void>;
  deletedTags: tags[];
  onRestoreTag: (tagId: string) => void | Promise<void>;
  onPermanentDeleteTag: (tagId: string) => void | Promise<void>;
  livros: Book[];
};

const classeCampo =
  "w-full rounded-md bg-fundo p-2 text-sm outline-none focus:ring-2 focus:ring-botao-claro [color-scheme:dark]";

const semBarra = "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

const AVISO_DESCARTAR = "Descartar as alterações não salvas desta tag?";

function TagManager({
  livros,
  aberto,
  allTags,
  medias,
  onClose,
  onCustomizeTag,
  onDeleteTag,
  deletedTags,
  onRestoreTag,
  onPermanentDeleteTag,
  onCreateCategory,
  categoriaPadraoId,
  onChangeAutoTags,
  onChangeCategoriaPadrao,
  editarTagId = null,
}: TagManagerProps) {
  const [busca, setBusca] = useState("");
  const [novaTag, setNovaTag] = useState("");
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  // Tag que acabou de ser criada: o editor já abre com o nome em foco
  const [recemCriadaId, setRecemCriadaId] = useState<string | null>(null);
  const [ordem, setOrdem] = useState<"nome" | "mais" | "menos">("nome");
  const [mostrarLixeira, setMostrarLixeira] = useState(false);

  // O editor avisa aqui se há alterações não salvas
  const sujaRef = useRef(false);
  const listaRef = useRef<HTMLDivElement>(null);

  function tentarFechar() {
    if (sujaRef.current && !window.confirm(AVISO_DESCARTAR)) return;

    sujaRef.current = false;
    onClose();
  }

  const fecharEstavel = useEstavel(tentarFechar);

  useEffect(() => {
    if (!aberto) {
      setSelecionadaId(null);
      setRecemCriadaId(null);
      setBusca("");
      setNovaTag("");
      setMostrarLixeira(false);
      sujaRef.current = false;
      return;
    }

    function aoTeclar(e: KeyboardEvent) {
      if (e.key === "Escape") fecharEstavel();
    }

    window.addEventListener("keydown", aoTeclar);

    return () => window.removeEventListener("keydown", aoTeclar);
  }, [aberto, fecharEstavel]);

  // Tag criada fora do gerenciador (ex.: digitada na barra "Adicionar Tag")
  useEffect(() => {
    if (!aberto || !editarTagId) return;

    setSelecionadaId(editarTagId);
    setRecemCriadaId(editarTagId);
  }, [aberto, editarTagId]);

  // Mantém a tag selecionada visível na lista (ao criar, ao usar as setas)
  useEffect(() => {
    if (!selecionadaId) return;

    listaRef.current
      ?.querySelector(`[data-tag-id="${selecionadaId}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selecionadaId, aberto]);

  // Quantas mídias e livros usam cada tag
  const contagens = useMemo(() => {
    const deMidias = new Map<string, number>();
    const deLivros = new Map<string, number>();

    for (const media of medias) {
      for (const tag of media.tags) {
        deMidias.set(tag.id, (deMidias.get(tag.id) ?? 0) + 1);
      }
    }

    for (const livro of livros) {
      for (const id of livro.tagIds) {
        deLivros.set(id, (deLivros.get(id) ?? 0) + 1);
      }
    }

    return { midias: deMidias, livros: deLivros };
  }, [medias, livros]);

  const totalDeUsos = (id: string) =>
    (contagens.midias.get(id) ?? 0) + (contagens.livros.get(id) ?? 0);

  const prefs = useTagPrefs();

  if (!aberto) return null;

  const termo = busca.trim().toLowerCase();

  const lista = (mostrarLixeira ? deletedTags : allTags)
    .filter((t) => !termo || tagCorresponde(t, termo))
    .sort((a, b) => {
      if (ordem !== "nome") {
        const diferenca =
          ordem === "mais"
            ? totalDeUsos(b.id) - totalDeUsos(a.id)
            : totalDeUsos(a.id) - totalDeUsos(b.id);

        if (diferenca !== 0) return diferenca;
      }

      return a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
    });

  // Sempre a versão mais recente da tag (muda depois de salvar)
  const selecionada = allTags.find((t) => t.id === selecionadaId) ?? null;

  // Troca a seleção, avisando se há alterações não salvas.
  // Devolve false se o usuário desistiu de trocar.
  function selecionar(id: string | null): boolean {
    if (id === selecionadaId) return true;

    if (sujaRef.current && !window.confirm(AVISO_DESCARTAR)) return false;

    sujaRef.current = false;
    setSelecionadaId(id);
    setRecemCriadaId(null);

    return true;
  }

  function excluir(tag: tags) {
    const usos = totalDeUsos(tag.id);
    const confirmar = window.confirm(
      usos > 0
        ? `A tag "${tag.name}" está em ${usos} ${usos === 1 ? "item" : "itens"}. Ela será enviada para a lixeira e continuará associada a esses itens. Continuar?`
        : `Enviar a tag "${tag.name}" para a lixeira?`
    );
    if (!confirmar) return;
    sujaRef.current = false;
    void onDeleteTag(tag.id);
    setSelecionadaId(null);
  }

  function restaurar(tag: tags) {
    void onRestoreTag(tag.id);
  }

  function excluirPermanentemente(tag: tags) {
    if (!window.confirm(`Excluir permanentemente a tag "${tag.name}"? As associações com mídias e livros também serão removidas. Essa ação não pode ser desfeita.`)) return;
    void onPermanentDeleteTag(tag.id);
  }

  async function criarCategoriaTags() {
    const categoria = await onCreateCategory("Tags", null);

    if (categoria) onChangeCategoriaPadrao(categoria.id);
  }

  async function criar() {
    const texto = novaTag.trim();

    if (!texto) return;

    const criada = await onCreateCategory(texto, categoriaPadraoId);

    setNovaTag("");

    if (!criada) return;

    // Limpa a busca para a tag aparecer na lista e abre o editor dela
    setBusca("");

    if (selecionar(criada.id)) setRecemCriadaId(criada.id);
  }

  // Setas para cima e para baixo percorrem a lista
  function aoTeclarNaLista(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;

    const atual = (e.target as HTMLElement).closest<HTMLElement>("[data-tag-id]")
      ?.dataset.tagId;

    if (!atual) return;

    e.preventDefault();

    const indice = lista.findIndex((t) => t.id === atual);
    const proxima = lista[indice + (e.key === "ArrowDown" ? 1 : -1)];

    if (!proxima) return;

    if (selecionar(proxima.id)) {
      requestAnimationFrame(() =>
        listaRef.current
          ?.querySelector<HTMLElement>(`[data-tag-id="${proxima.id}"]`)
          ?.focus()
      );
    }
  }

  const midiasDaSelecionada = selecionada
    ? (contagens.midias.get(selecionada.id) ?? 0)
    : 0;
  const livrosDaSelecionada = selecionada
    ? (contagens.livros.get(selecionada.id) ?? 0)
    : 0;
  const favoritaSelecionada = selecionada
    ? prefs.favoritas.includes(selecionada.id)
    : false;

  return (
    <div
      data-painel-filtros
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm animate-fade-in"
      onClick={tentarFechar}
    >
      <div
        className="flex h-[78vh] min-h-[440px] w-full max-w-5xl animate-pop flex-col rounded-3xl border border-border bg-base text-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 pb-3 pt-5">
          <h2 className="font-Alexandria text-lg font-[700]">Gerenciar tags</h2>

          <button
            type="button"
            onClick={tentarFechar}
            title="Fechar"
            className="hover:opacity-60"
          >
            <FaTimes />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 pb-5">
          {/* Lista de tags */}
          <aside className="flex w-72 shrink-0 flex-col pl-6 pr-4">
            <div className="mb-2 flex items-baseline justify-between">
              <h3 className="font-Alexandria text-base font-[500]">{mostrarLixeira ? "Lixeira" : "Tags"}</h3>
              <button type="button" onClick={() => { selecionar(null); setMostrarLixeira((v) => !v); setBusca(""); }} className="text-xs text-gray-300 hover:text-white">
                {mostrarLixeira ? "Ver tags" : `Lixeira (${deletedTags.length})`}
              </button>
            </div>

            <input
              type="text"
              autoComplete="off"
              placeholder="Buscar tag..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className={`${classeCampo} mb-2`}
            />

            <select
              value={ordem}
              onChange={(e) =>
                setOrdem(e.target.value as "nome" | "mais" | "menos")
              }
              title="Ordenar"
              className={`${classeCampo} mb-2`}
            >
              <option value="nome">Nome (A–Z)</option>
              <option value="mais">Mais usadas</option>
              <option value="menos">Menos usadas</option>
            </select>

            {!mostrarLixeira && <div className="mb-3 flex gap-2">
              <input
                type="text"
                autoComplete="off"
                placeholder="Nova tag..."
                value={novaTag}
                onChange={(e) => setNovaTag(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && criar()}
                className={`${classeCampo} min-w-0 flex-1`}
              />

              <button
                type="button"
                onClick={criar}
                disabled={!novaTag.trim()}
                className="shrink-0 rounded-md bg-botao px-3 text-sm hover:brightness-110 disabled:opacity-40"
              >
                Criar
              </button>
            </div>}

            <div
              ref={listaRef}
              onKeyDown={aoTeclarNaLista}
              className={`min-h-0 flex-1 space-y-0.5 overflow-y-auto ${semBarra}`}
            >
              {lista.length === 0 ? (
                <p className="py-6 text-center text-sm text-gray-300">
                  Nenhuma tag encontrada.
                </p>
              ) : mostrarLixeira ? (
                deletedTags.filter((t) => !termo || tagCorresponde(t, termo)).map((tag) => (
                  <div key={tag.id} className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 hover:bg-white/5">
                    <TagChip tag={tag} className="min-w-0 max-w-full truncate" />
                    <div className="flex shrink-0 gap-2 text-xs">
                      <button type="button" onClick={() => restaurar(tag)} className="text-green-300 hover:text-green-200">Restaurar</button>
                      <button type="button" onClick={() => excluirPermanentemente(tag)} className="text-red-300 hover:text-red-200">Excluir</button>
                    </div>
                  </div>
                ))
              ) : (
                lista.map((tag) => {
                  const ativa = tag.id === selecionadaId;
                  const fav = prefs.favoritas.includes(tag.id);

                  return (
                    <button
                      key={tag.id}
                      type="button"
                      data-tag-id={tag.id}
                      aria-current={ativa}
                      onClick={() => selecionar(tag.id)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition ${
                        ativa ? "bg-white/15" : "hover:bg-white/10"
                      }`}
                    >
                      <TagChip tag={tag} className="min-w-0 max-w-full truncate" />

                      <span className="ml-auto flex shrink-0 items-center gap-1.5 text-xs text-gray-300">
                        {fav && <FaStar className="h-3 w-3 text-yellow-300" />}
                        {totalDeUsos(tag.id)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {!mostrarLixeira && <div className="mt-3 border-t border-border pt-3">
              <label className="mb-1 block text-xs text-gray-300">
                Categoria das novas tags
              </label>

              <div className="flex gap-2">
                <select
                  value={categoriaPadraoId ?? ""}
                  onChange={(e) => onChangeCategoriaPadrao(e.target.value || null)}
                  className={`${classeCampo} min-w-0 flex-1`}
                >
                  <option value="">Nenhuma</option>
                  {allTags
                    .filter((t) => t.parentTagId === null)
                    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>

                {!allTags.some((t) => t.name.toLowerCase() === "tags") && (
                  <button
                    type="button"
                    onClick={criarCategoriaTags}
                    className="shrink-0 rounded-md bg-botao px-3 text-sm hover:brightness-110"
                  >
                    Criar "Tags"
                  </button>
                )}
              </div>
            </div>}
          </aside>

          <div className="my-1 w-1 shrink-0 rounded-full bg-gray-400/70" />

          {/* Configurações da tag selecionada */}
          <section className="flex min-w-0 flex-1 flex-col">
            {selecionada ? (
              <>
                <header className="flex items-center justify-between gap-3 px-6 pb-1">
                  <h3 className="font-Alexandria text-sm font-[500] uppercase tracking-wide text-gray-300">
                    Configurações da tag
                  </h3>

                  <div className="flex items-center gap-3 text-xs text-gray-300">
                    <span>
                      {midiasDaSelecionada}{" "}
                      {midiasDaSelecionada === 1 ? "mídia" : "mídias"}
                      {livrosDaSelecionada > 0 &&
                        ` · ${livrosDaSelecionada} ${
                          livrosDaSelecionada === 1 ? "livro" : "livros"
                        }`}
                    </span>

                    <button
                      type="button"
                      title={
                        favoritaSelecionada
                          ? "Remover dos favoritos"
                          : "Favoritar"
                      }
                      aria-pressed={favoritaSelecionada}
                      onClick={() => alternarFavorita(selecionada.id)}
                      className={`rounded p-1 transition hover:brightness-125 ${
                        favoritaSelecionada ? "text-yellow-300" : "text-gray-400"
                      }`}
                    >
                      {favoritaSelecionada ? <FaStar /> : <FaRegStar />}
                    </button>
                  </div>
                </header>

                <TagEditor
                  key={selecionada.id}
                  tag={selecionada}
                  allTags={allTags}
                  onSave={onCustomizeTag}
                  onChangeAutoTags={onChangeAutoTags}
                  onCreateCategory={onCreateCategory}
                  onDelete={() => excluir(selecionada)}
                  onDirtyChange={(suja) => {
                    sujaRef.current = suja;
                  }}
                  focarNome={recemCriadaId === selecionada.id}
                />
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center px-8 text-center text-sm text-gray-300">
                {mostrarLixeira ? "Selecione uma tag na lixeira para restaurar ou excluir permanentemente." : allTags.length === 0
                  ? "Nenhuma tag ainda. Crie a primeira no campo ao lado."
                  : "Selecione uma tag na lista para editar cor, categoria, prioridade e sinônimos."}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default TagManager;
