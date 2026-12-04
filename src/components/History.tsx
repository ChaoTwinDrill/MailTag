
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { LIBRARY_ID } from "../lib/library";
import {
  FaTimes,
  FaHistory,
  FaSearch,
  FaChevronDown,
} from "react-icons/fa";

type RegistroHistorico = {
  id: string;
  action: string;
  description: string;
  entity_type: string;
  entity_id: string | null;
  created_at: string;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
};

const TAMANHO_PAGINA = 50;

const classeCampo =
  "w-full rounded-md bg-fundo p-2 text-sm outline-none focus:ring-2 focus:ring-botao-claro [color-scheme:dark]";

const semBarra = "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

const tipos = [
  { valor: "", nome: "Todas as alterações" },
  { valor: "tag_renamed", nome: "Tags renomeadas" },
  { valor: "tag_deleted", nome: "Tags excluídas" },
  { valor: "tag_restored", nome: "Tags restauradas" },
  {
    valor: "tag_permanently_deleted",
    nome: "Tags excluídas permanentemente",
  },
  { valor: "media_deleted", nome: "Mídias excluídas" },
  { valor: "book_deleted", nome: "Livros excluídos" },
];

function formatarData(data: string) {
  const hoje = new Date();
  const dataRegistro = new Date(data);

  const inicioHoje = new Date(
    hoje.getFullYear(),
    hoje.getMonth(),
    hoje.getDate()
  );

  const inicioRegistro = new Date(
    dataRegistro.getFullYear(),
    dataRegistro.getMonth(),
    dataRegistro.getDate()
  );

  const diferenca = Math.round(
    (inicioHoje.getTime() - inicioRegistro.getTime()) / 86400000
  );

  if (diferenca === 0) return "Hoje";
  if (diferenca === 1) return "Ontem";

  return dataRegistro.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function formatarHorario(data: string) {
  return new Date(data).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

type HistoryProps = {
  aberto: boolean;
  onClose: () => void;
};

function History({ aberto, onClose }: HistoryProps) {
  const [registros, setRegistros] = useState<RegistroHistorico[]>([]);
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [temMais, setTemMais] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) return;

    let cancelado = false;

    async function carregar() {
      setCarregando(true);
      setErro(null);
      setRegistros([]);
      setTemMais(true);

      let consulta = supabase
        .from("change_history")
        .select(`
                id,
                action,
                description,
                entity_type,
                entity_id,
                created_at,
                user_id,
                user_name,
                user_email
                `)
        .eq("library_id", LIBRARY_ID)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });

      if (busca.trim()) {
        consulta = consulta.ilike("description", `%${busca.trim()}%`);
      }

      if (tipo) {
        consulta = consulta.eq("action", tipo);
      }

      const { data, error } = await consulta.range(
        0,
        TAMANHO_PAGINA - 1
      );

      if (cancelado) return;

      if (error) {
        console.error("Erro ao carregar histórico:", error);
        setErro("Não foi possível carregar o histórico.");
      } else {
        const lista = (data ?? []) as RegistroHistorico[];
        setRegistros(lista);
        setTemMais(lista.length === TAMANHO_PAGINA);
      }

      setCarregando(false);
    }

    carregar();

    return () => {
      cancelado = true;
    };
  }, [aberto, busca, tipo]);

  async function carregarMais() {
    if (carregandoMais || !temMais) return;

    setCarregandoMais(true);
    setErro(null);

    const inicio = registros.length;

    let consulta = supabase
      .from("change_history")
      .select(`
            id,
            action,
            description,
            entity_type,
            entity_id,
            created_at,
            user_id,
            user_name,
            user_email
            `)
      .eq("library_id", LIBRARY_ID)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    if (busca.trim()) {
      consulta = consulta.ilike("description", `%${busca.trim()}%`);
    }

    if (tipo) {
      consulta = consulta.eq("action", tipo);
    }

    const { data, error } = await consulta.range(
      inicio,
      inicio + TAMANHO_PAGINA - 1
    );

    if (error) {
      console.error("Erro ao carregar mais histórico:", error);
      setErro("Não foi possível carregar mais registros.");
    } else {
      const lista = (data ?? []) as RegistroHistorico[];
      setRegistros((atuais) => [...atuais, ...lista]);
      setTemMais(lista.length === TAMANHO_PAGINA);
    }

    setCarregandoMais(false);
  }

  if (!aberto) return null;

  const grupos = registros.reduce<Record<string, RegistroHistorico[]>>(
    (resultado, registro) => {
      const data = formatarData(registro.created_at);
      (resultado[data] ??= []).push(registro);
      return resultado;
    },
    {}
  );

    return (
    <div
      data-painel-historico
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <section
        className="flex h-[78vh] min-h-[440px] w-full max-w-5xl animate-pop flex-col rounded-3xl border border-border bg-base text-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex items-center justify-between px-6 pb-3 pt-5">
          <div className="flex items-center gap-3">
            <FaHistory className="text-lg text-botao-claro" />

            <div>
              <h2 className="font-Alexandria text-lg font-[700]">
                Histórico de alterações
              </h2>
              <p className="text-xs text-gray-400">
                As últimas 200 alterações da biblioteca
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Fechar"
            className="hover:opacity-60"
          >
            <FaTimes />
          </button>
        </div>

        {/* Pesquisa e filtros */}
        <div className="px-6 pb-4">
          <div className="flex gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <FaSearch className="shrink-0 text-sm text-gray-400" />

                <input
                  type="text"
                  autoComplete="off"
                  placeholder="Pesquisar no histórico..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className={`${classeCampo} min-w-0`}
                />
              </div>

              <select
                value={tipo}
                onChange={(e) => setTipo(e.target.value)}
                title="Filtrar por tipo"
                className={`${classeCampo} max-w-xs`}
              >
                {tipos.map((opcao) => (
                  <option key={opcao.valor} value={opcao.valor}>
                    {opcao.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="mx-6 h-px shrink-0 bg-border" />

        {/* Registros */}
        <div className={`min-h-0 flex-1 overflow-y-auto px-6 py-4 ${semBarra}`}>
          {carregando ? (
            <p className="py-10 text-center text-sm text-gray-300">
              Carregando histórico...
            </p>
          ) : erro && registros.length === 0 ? (
            <p className="py-10 text-center text-sm text-red-300">
              {erro}
            </p>
          ) : registros.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <FaHistory className="mb-3 text-3xl text-gray-500/40" />
              <p className="text-sm text-gray-300">
                Nenhuma alteração encontrada.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {Object.entries(grupos).map(([data, itens]) => (
                <div key={data}>
                  <h3 className="mb-3 font-Alexandria text-sm font-[500] uppercase tracking-wide text-gray-300">
                    {data}
                  </h3>

                  <div className="space-y-1">
                    {itens.map((registro) => (
                      <article
                        key={registro.id}
                        className="flex items-center gap-3 rounded-lg px-3 py-3 transition hover:bg-white/5"
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-botao text-botao-claro">
                          <FaHistory />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm">
                            {registro.description}
                          </p>

                          <p className="mt-1 text-xs text-gray-400">
                            {formatarHorario(registro.created_at)}
                          </p>

                          <p className="mt-1 text-xs text-gray-500">
                            Feito por:{" "}
                            {registro.user_name ||
                              registro.user_email ||
                              "Usuário desconhecido"}
                          </p>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {erro && registros.length > 0 && (
            <p className="mt-3 text-center text-xs text-red-300">
              {erro}
            </p>
          )}

          {!carregando && registros.length > 0 && temMais && (
            <button
              type="button"
              onClick={carregarMais}
              disabled={carregandoMais}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-md bg-botao py-2.5 text-sm transition hover:brightness-110 disabled:opacity-40"
            >
              {carregandoMais ? "Carregando..." : "Carregar mais"}
              {!carregandoMais && <FaChevronDown />}
            </button>
          )}

          {!carregando && registros.length > 0 && !temMais && (
            <p className="py-5 text-center text-xs text-gray-400">
              Você chegou ao início do histórico.
            </p>
          )}
        </div>

        {/* Rodapé */}
        <div className="flex items-center justify-between border-t border-border px-6 py-3">
          <span className="text-xs text-gray-400">
            {registros.length} registro(s) carregado(s)
          </span>

          <span className="text-xs text-gray-500">
            Limite de 200 registros
          </span>
        </div>
      </section>
    </div>
  );
}

export default History;
