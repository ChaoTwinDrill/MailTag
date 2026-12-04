import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { appDataDir, join } from "@tauri-apps/api/path";
import { readFile } from "@tauri-apps/plugin-fs";
import { zipSync } from "fflate";
import type { Media } from "../components/types/media";
import type { Book } from "../components/types/book";
import { obterArquivoCacheado } from "./cache";
import { supabase } from "./supabase";
import { LIBRARY_ID } from "./library";

function nomeSeguro(nome: string) {
  return nome.replace(/[\\/:*?"<>|]/g, "_").trim() || "arquivo";
}

async function obterBytes(chave: string): Promise<Uint8Array> {
  await obterArquivoCacheado(chave);

  const pasta = await appDataDir();
  const caminho = await join(pasta, "cache", ...chave.split("/"));

  return readFile(caminho);
}

function adicionarArquivo(
  arquivos: Record<string, Uint8Array>,
  caminho: string,
  dados: Uint8Array
) {
  const partes = caminho.split("/");
  const nome = partes.pop()!;
  const pasta = partes.join("/");
  const ponto = nome.lastIndexOf(".");
  const base = ponto > 0 ? nome.slice(0, ponto) : nome;
  const extensao = ponto > 0 ? nome.slice(ponto) : "";

  let candidato = nome;
  let contador = 1;

  while (arquivos[[pasta, candidato].filter(Boolean).join("/")]) {
    candidato = `${base} (${contador++})${extensao}`;
  }

  arquivos[[pasta, candidato].filter(Boolean).join("/")] = dados;
}

async function baixarZip(
  arquivos: Record<string, Uint8Array>,
  nomeArquivo: string
) {
  const zip = zipSync(arquivos, { level: 6 });

  const caminho = await save({
    title: "Salvar arquivo ZIP",
    defaultPath: `${nomeArquivo}.zip`,
    filters: [
      {
        name: "Arquivo ZIP",
        extensions: ["zip"],
      },
    ],
  });

  if (!caminho) return;

  await writeFile(caminho, zip);
}

export async function exportarMediasZip(
  medias: Media[],
  nomeArquivo: string
) {
  if (medias.length === 0) return;

  const arquivos: Record<string, Uint8Array> = {};

  for (const media of medias) {
    const dados = await obterBytes(media.r2Key);
    adicionarArquivo(arquivos, nomeSeguro(media.name), dados);
  }

  await baixarZip(arquivos, nomeArquivo);
}

export async function exportarLivroZip(livro: Book) {
  const { data, error } = await supabase
    .from("medias")
    .select("name, r2_key, page_position")
    .eq("library_id", LIBRARY_ID)
    .eq("book_id", livro.id)
    .eq("book_role", "page")
    .is("deleted_at", null)
    .order("page_position", { ascending: true });

  if (error) {
    throw new Error(`Não foi possível listar as páginas: ${error.message}`);
  }

  if (!data?.length) {
    throw new Error("Este livro não possui páginas para exportar.");
  }

  const arquivos: Record<string, Uint8Array> = {};
  const pasta = nomeSeguro(livro.name);

  if (livro.coverR2Key) {
    const extensao = livro.coverR2Key.split(".").pop() || "jpg";
    const capa = await obterBytes(livro.coverR2Key);

    adicionarArquivo(
      arquivos,
      `${pasta}/00 - Capa.${nomeSeguro(extensao)}`,
      capa
    );
  }

  for (let i = 0; i < data.length; i++) {
    const pagina = data[i];
    const dados = await obterBytes(pagina.r2_key);
    const numero = String(i + 1).padStart(3, "0");

    adicionarArquivo(
      arquivos,
      `${pasta}/${numero} - ${nomeSeguro(pagina.name)}`,
      dados
    );
  }

  await baixarZip(arquivos, pasta);
}
