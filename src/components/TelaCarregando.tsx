type TelaCarregandoProps = {
  texto?: string;
};

// Tela de espera com o fundo do app, para não piscar em branco
// enquanto a sessão e a galeria carregam.
export default function TelaCarregando({ texto = "Carregando..." }: TelaCarregandoProps) {
  return (
    <main
      role="status"
      aria-live="polite"
      className="flex h-screen flex-col items-center justify-center gap-4 bg-fundo"
    >
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-botao-claro" />
      <p className="font-Alexandria text-sm font-[500] text-white/60">{texto}</p>
    </main>
  );
}
