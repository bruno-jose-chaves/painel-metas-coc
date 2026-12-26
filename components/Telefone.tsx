"use client";
import { useState } from "react";

// Telefone legível e copiável. Na fila o vendedor lia "47988112233" e
// redigitava no Pigeon; agora lê "(47) 98811-2233" e copia com um clique.
// Não abre WhatsApp pessoal de propósito: a conversa tem que nascer no Pigeon,
// que é onde o painel enxerga o atendimento.
export function formatarTelefone(t: string | null | undefined) {
  const d = String(t ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t ?? "";
}

export default function Telefone({ t }: { t: string | null | undefined }) {
  const [copiado, setCopiado] = useState(false);
  if (!t) return <>-</>;
  const copiar = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(String(t).replace(/\D/g, ""));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1400);
    } catch { /* navegador sem área de transferência */ }
  };
  return (
    <button type="button" className="telefone num" onClick={copiar} title="Copiar o número">
      {copiado ? "copiado" : formatarTelefone(t)}
    </button>
  );
}
