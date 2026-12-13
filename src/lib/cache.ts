import { appDataDir, join } from "@tauri-apps/api/path";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  copyFile,
  exists,
  mkdir,
  readFile,
  remove,
  writeFile,
} from "@tauri-apps/plugin-fs";

import { supabase } from "./supabase";
import { LIBRARY_ID } from "./library";

const WORKER_URL = "https://mailtag-api.oririkkj.workers.dev/";

const jaNoCache = new Map<string, string>();

export function obterCacheSincrono(
  chave: string | null | undefined
): string | undefined {
  return chave ? jaNoCache.get(chave) : undefined;
}

async function resolverCaminho(chave: string) {
  // Impede caminhos fora da pasta da galeria
  if (!chave.startsWith(`${LIBRARY_ID}/`)) {
    throw new Error("Chave de arquivo inválida.");
  }

  const partes = chave.split("/");

  if (partes.some((parte) => !parte || parte === "." || parte === "..")) {
    throw new Error("Caminho de arquivo inválido.");
  }

  // Local do cache no computador
  const pastaCache = await appDataDir();
  const caminho = await join(pastaCache, "cache", ...partes);
  const pastaArquivo = await join(pastaCache, "cache", ...partes.slice(0, -1));

  return { caminho, pastaArquivo };
}

// Grava um arquivo que o app já tem em memória (ex.: miniatura recém-criada
// na importação) no cache, evitando baixá-lo do R2 depois.
export async function salvarArquivoNoCache(
  chave: string,
  conteudo: Uint8Array
): Promise<string> {
  const { caminho, pastaArquivo } = await resolverCaminho(chave);

  await mkdir(pastaArquivo, { recursive: true });
  await writeFile(caminho, conteudo);

  const src = convertFileSrc(caminho);
  jaNoCache.set(chave, src);

  return src;
}

// Copia um arquivo do disco para o cache sem carregá-lo na memória
// (ex.: o original de uma mídia recém-importada).
export async function copiarArquivoParaCache(
  chave: string,
  origem: string
): Promise<string> {
  const { caminho, pastaArquivo } = await resolverCaminho(chave);

  await mkdir(pastaArquivo, { recursive: true });
  await copyFile(origem, caminho);

  const src = convertFileSrc(caminho);
  jaNoCache.set(chave, src);

  return src;
}

async function baixarParaCache(chave: string): Promise<string> {
  const { caminho, pastaArquivo } = await resolverCaminho(chave);

  // Se já existe, reutiliza sem baixar novamente
  if (await exists(caminho)) {
    const src = convertFileSrc(caminho);
    jaNoCache.set(chave, src);
    return src;
  }

  // Obter sessão do usuário
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new Error("Usuário não autenticado.");
  }

  // Baixar arquivo do R2 através do Worker
  const resposta = await fetch(
    `${WORKER_URL}?key=${encodeURIComponent(chave)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        "X-Library-Id": LIBRARY_ID,
      },
    }
  );

  if (!resposta.ok) {
    throw new Error(`Erro ao baixar arquivo: ${resposta.status}`);
  }

  // Criar pasta e salvar arquivo localmente
  await mkdir(pastaArquivo, { recursive: true });

  try {
    if (resposta.body) {
      // Grava em fluxo, sem carregar o arquivo inteiro na memória
      await writeFile(caminho, resposta.body);
    } else {
      await writeFile(caminho, new Uint8Array(await resposta.arrayBuffer()));
    }
  } catch (erro) {
    // Não deixa um arquivo incompleto no cache
    await remove(caminho).catch(() => {});
    throw erro;
  }

  const src = convertFileSrc(caminho);
  jaNoCache.set(chave, src);

  return src;
}

const MAX_PRIMEIRO_PLANO = 6;
const MAX_SEGUNDO_PLANO = 2;

type Item = { fila: Fila; executar: () => void };

class Fila {
  private ativos = 0;
  private itens: Item[] = [];

  constructor(private readonly max: number) {}

  empurrar(item: Item) {
    this.itens.push(item);
    this.andar();
  }

  remover(item: Item): boolean {
    const i = this.itens.indexOf(item);

    if (i < 0) return false;

    this.itens.splice(i, 1);
    return true;
  }

  terminou() {
    this.ativos--;
    this.andar();
  }

  private andar() {
    while (this.ativos < this.max && this.itens.length > 0) {
      const item = this.itens.pop()!;

      this.ativos++;
      item.executar();
    }
  }
}

const filaPrimeiroPlano = new Fila(MAX_PRIMEIRO_PLANO);
const filaSegundoPlano = new Fila(MAX_SEGUNDO_PLANO);

type Pedido = {
  promessa: Promise<string>;
  item: Item;
  // Quantos componentes ainda querem este arquivo
  interessados: number;
  iniciado: boolean;
  rejeitar: (erro: unknown) => void;
};

// Pedidos em andamento ou na fila, para não baixar o mesmo arquivo duas vezes
// e evitar que alguém leia um arquivo ainda sendo gravado.
const pedidos = new Map<string, Pedido>();

function criarPedido(chave: string, segundoPlano: boolean): Pedido {
  let resolver!: (src: string) => void;
  let rejeitar!: (erro: unknown) => void;

  const promessa = new Promise<string>((res, rej) => {
    resolver = res;
    rejeitar = rej;
  });

  // Quem cancela já ignora o erro; isto evita aviso de rejeição não tratada
  promessa.catch(() => {});

  const item: Item = {
    fila: segundoPlano ? filaSegundoPlano : filaPrimeiroPlano,
    executar: () => {
      const fila = item.fila;

      pedido.iniciado = true;

      baixarParaCache(chave)
        .then(resolver, rejeitar)
        .finally(() => {
          if (pedidos.get(chave) === pedido) pedidos.delete(chave);
          fila.terminou();
        });
    },
  };

  const pedido: Pedido = {
    promessa,
    item,
    interessados: 0,
    iniciado: false,
    rejeitar,
  };

  pedidos.set(chave, pedido);
  item.fila.empurrar(item);

  return pedido;
}

function cancelarPedido(chave: string, pedido: Pedido) {
  pedido.item.fila.remover(pedido.item);

  if (pedidos.get(chave) === pedido) pedidos.delete(chave);

  pedido.rejeitar(new Error("Download cancelado."));
}

type OpcoesCache = {
  // Se for abortado antes do download começar e ninguém mais precisar do
  // arquivo, o download sai da fila (ex.: o card saiu da tela).
  sinal?: AbortSignal;
  // Para prefetch: usa a fila de segundo plano, que não atrapalha miniaturas.
  segundoPlano?: boolean;
};

export function obterArquivoCacheado(
  chave: string,
  opcoes: OpcoesCache = {}
): Promise<string> {
  const conhecido = jaNoCache.get(chave);

  if (conhecido) return Promise.resolve(conhecido);

  let pedido = pedidos.get(chave);

  if (!pedido) {
    pedido = criarPedido(chave, Boolean(opcoes.segundoPlano));
  } else if (
    !opcoes.segundoPlano &&
    !pedido.iniciado &&
    pedido.item.fila === filaSegundoPlano &&
    filaSegundoPlano.remover(pedido.item)
  ) {
    // Alguém precisa agora do que estava só em prefetch: promove
    pedido.item.fila = filaPrimeiroPlano;
    filaPrimeiroPlano.empurrar(pedido.item);
  }

  const atual = pedido;

  atual.interessados++;

  const sinal = opcoes.sinal;

  if (sinal) {
    const soltar = () => {
      atual.interessados--;

      if (atual.interessados <= 0 && !atual.iniciado) {
        cancelarPedido(chave, atual);
      }
    };

    if (sinal.aborted) soltar();
    else sinal.addEventListener("abort", soltar, { once: true });
  }

  return atual.promessa;
}

// Devolve o arquivo do cache como Blob, para tocar por uma URL "blob:".
// Plano B para quando o navegador do sistema (WebKitGTK, no Linux) recusa a
// URL "asset://" de um vídeo. Lê o arquivo inteiro para a memória, então só
// deve ser usado com arquivos de tamanho razoável.
export async function lerArquivoDoCacheComoBlob(
  chave: string,
  tipo: string
): Promise<Blob> {
  // Garante que o arquivo está baixado e guarda a URL para o plano C
  const src = await obterArquivoCacheado(chave);

  const texto = (erro: unknown) =>
    erro instanceof Error ? erro.message : String(erro);

  try {
    const { caminho } = await resolverCaminho(chave);
    const bytes = await readFile(caminho);

    return new Blob([bytes as unknown as BlobPart], { type: tipo });
  } catch (erroLeitura) {
    // Plano C: o app pode não ter permissão de leitura do plugin de arquivos
    try {
      const resposta = await fetch(src);

      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);

      const blob = await resposta.blob();

      return new Blob([blob], { type: tipo });
    } catch (erroFetch) {
      throw new Error(
        `leitura direta: ${texto(erroLeitura)}; via asset: ${texto(erroFetch)}`
      );
    }
  }
}

// Remove arquivos do cache local (ex.: quando uma mídia é excluída).
export async function removerDoCache(
  chaves: (string | null | undefined)[]
): Promise<void> {
  for (const chave of chaves) {
    if (!chave) continue;

    try {
      const { caminho } = await resolverCaminho(chave);

      jaNoCache.delete(chave);

      if (await exists(caminho)) {
        await remove(caminho);
      }
    } catch (erro) {
      console.error("Erro ao remover arquivo do cache:", chave, erro);
    }
  }
}
