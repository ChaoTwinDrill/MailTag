import { lerArquivoDoCacheComoBlob } from "./cache";

// Vídeos entregues ao player como "blob:" (plano B do Linux) ficam inteiros na
// memória. Este módulo compartilha o mesmo blob entre o card, o painel de
// informações e o visualizador, em vez de ler o arquivo de novo em cada um, e
// libera a memória quando ninguém mais usa.

type Entrada = {
  url: string;
  bytes: number;
  // Quantos componentes estão usando este blob agora
  usos: number;
  ultimoUso: number;
};

// Blobs que ninguém está usando continuam na memória por um tempo, para
// reabrir rápido, até este total. Os que estão em uso nunca são descartados.
const LIMITE_OCIOSO_BYTES = 200 * 1024 * 1024;

const entradas = new Map<string, Entrada>();
const carregando = new Map<string, Promise<Entrada>>();

function limparOciosos() {
  const agora = Date.now();

  // O mais antigo primeiro. Os usados há pouco ficam de fora, para não
  // descartar um blob que acabou de ser criado e está sendo entregue.
  const ociosos = [...entradas.entries()]
    .filter(([, e]) => e.usos === 0 && agora - e.ultimoUso > 2000)
    .sort((a, b) => a[1].ultimoUso - b[1].ultimoUso);

  let total = [...entradas.values()]
    .filter((e) => e.usos === 0)
    .reduce((soma, e) => soma + e.bytes, 0);

  for (const [chave, entrada] of ociosos) {
    if (total <= LIMITE_OCIOSO_BYTES) break;

    URL.revokeObjectURL(entrada.url);
    entradas.delete(chave);
    total -= entrada.bytes;
  }
}

export async function adquirirBlob(
  chave: string,
  tipo: string
): Promise<{ url: string; liberar: () => void }> {
  let entrada = entradas.get(chave);

  if (!entrada) {
    let promessa = carregando.get(chave);

    if (!promessa) {
      promessa = lerArquivoDoCacheComoBlob(chave, tipo)
        .then((blob) => {
          const nova: Entrada = {
            url: URL.createObjectURL(blob),
            bytes: blob.size,
            usos: 0,
            ultimoUso: Date.now(),
          };

          entradas.set(chave, nova);

          return nova;
        })
        .finally(() => carregando.delete(chave));

      carregando.set(chave, promessa);
    }

    entrada = await promessa;
  }

  const atual = entrada;

  atual.usos++;
  atual.ultimoUso = Date.now();

  let liberado = false;

  return {
    url: atual.url,
    liberar: () => {
      if (liberado) return;

      liberado = true;
      atual.usos--;
      atual.ultimoUso = Date.now();
      limparOciosos();
    },
  };
}
