"use client";
import Shell from "@/components/Shell";
import Guia from "@/components/telas/Guia";

export default function Page() {
  return <Shell>{({ papel }) => <Guia papelSistema={papel} />}</Shell>;
}
