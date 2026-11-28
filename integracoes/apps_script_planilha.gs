/**
 * Painel de Metas COC Online · envio automático da planilha "Coc Online - Comercial".
 *
 * Instalação (uma vez só):
 *   1. Na planilha, menu Extensões > Apps Script.
 *   2. Apague o conteúdo do arquivo Código.gs e cole este arquivo inteiro. Salve.
 *   3. Na engrenagem "Configurações do projeto", em "Propriedades do script",
 *      adicione a propriedade PAINEL_CHAVE com a chave do painel (a mesma que
 *      estava escrita na versão anterior deste script). A chave fica fora do
 *      código, e o código pode ser copiado sem levar a chave junto.
 *   4. No seletor de funções, escolha "instalar" e clique em Executar. Autorize
 *      com sua conta Google (agora o script também pede para enviar e-mail).
 *   5. Pronto: as abas "Vendas <ano>" do ano anterior em diante passam a ser
 *      enviadas a cada 15 minutos. Ano novo não exige mexer no script.
 *   6. Para carregar o histórico, execute "importarHistorico" uma vez.
 *
 * O script só lê a planilha. Nada é alterado nela.
 */

const PAINEL_URL = 'https://raelmxfhzplsvipnthrd.supabase.co/functions/v1/planilha-ingest';
// O ano da aba é descoberto pelo nome, e não escrito aqui.
const PADRAO_ABA = /^Vendas\s+(20\d\d)$/;
// Um aviso por e-mail a cada 6 horas no máximo, enquanto o erro continuar.
const INTERVALO_AVISO_MS = 6 * 60 * 60 * 1000;

function chave_() {
  const k = PropertiesService.getScriptProperties().getProperty('PAINEL_CHAVE');
  if (!k) throw new Error('Falta a propriedade PAINEL_CHAVE em Configurações do projeto > Propriedades do script.');
  return k;
}

function abasDeVenda_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheets()
    .map(function (a) { return a.getName(); })
    .map(function (n) { var m = n.match(PADRAO_ABA); return m ? { nome: n, ano: Number(m[1]) } : null; })
    .filter(function (x) { return x !== null; })
    .sort(function (a, b) { return a.ano - b.ano; });
}

// Devolve { codigo, texto }. Nunca lança erro por resposta do painel: quem
// chama decide o que fazer, para uma aba com problema não impedir as outras.
function enviarAba_(nomeAba) {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nomeAba);
  if (!aba) return { codigo: 0, texto: 'aba não encontrada' };
  const valores = aba.getDataRange().getDisplayValues();
  const payload = { aba: nomeAba, cabecalho: valores[0], linhas: valores.slice(1) };
  try {
    const resp = UrlFetchApp.fetch(PAINEL_URL, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-chave-painel': chave_() },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });
    const r = { codigo: resp.getResponseCode(), texto: resp.getContentText().slice(0, 500) };
    console.log(nomeAba + ': ' + r.codigo + ' ' + r.texto);
    return r;
  } catch (e) {
    console.log(nomeAba + ': falhou ' + e);
    return { codigo: 0, texto: String(e).slice(0, 500) };
  }
}

// Do ano anterior em diante. O ano anterior continua indo porque cancelamento
// e ajuste de venda do fim do ano acontecem em janeiro: sem isso, em 01/01 a
// aba do ano que acabou parava de chegar no painel e o cancelamento sumia.
function enviarVendasAtuais() {
  const anoMinimo = new Date().getFullYear() - 1;
  const alvo = abasDeVenda_().filter(function (a) { return a.ano >= anoMinimo; });
  const falhas = [];
  if (alvo.length === 0) falhas.push('Nenhuma aba "Vendas <ano>" de ' + anoMinimo + ' em diante.');
  alvo.forEach(function (a) {
    const r = enviarAba_(a.nome);
    if (r.codigo !== 200) falhas.push(a.nome + ': ' + (r.codigo || 'sem resposta') + ' ' + r.texto);
  });
  avisarSeFalhou_(falhas);
}

// Manda e-mail para o dono do script quando o envio falha, e outro quando
// volta a funcionar. Antes a falha só aparecia no log do Apps Script, que
// ninguém abre.
function avisarSeFalhou_(falhas) {
  const props = PropertiesService.getScriptProperties();
  const ultimoAviso = Number(props.getProperty('ULTIMO_AVISO') || 0);
  const estavaComErro = props.getProperty('COM_ERRO') === 'sim';
  const para = Session.getEffectiveUser().getEmail();
  if (falhas.length) {
    props.setProperty('COM_ERRO', 'sim');
    if (Date.now() - ultimoAviso < INTERVALO_AVISO_MS) return;
    props.setProperty('ULTIMO_AVISO', String(Date.now()));
    MailApp.sendEmail(para, 'Painel de Metas: a planilha de vendas não está chegando',
      'O envio automático da planilha "Coc Online - Comercial" para o Painel de Metas falhou.\n\n' +
      falhas.join('\n') + '\n\n' +
      'Erro 422 com "coluna ausente" quer dizer que uma coluna foi renomeada ou apagada na aba. ' +
      'Erro 401 quer dizer que a chave do painel nas propriedades do script está errada. ' +
      'Enquanto o erro continuar, este aviso se repete a cada 6 horas.');
  } else if (estavaComErro) {
    props.setProperty('COM_ERRO', 'nao');
    props.setProperty('ULTIMO_AVISO', '0');
    MailApp.sendEmail(para, 'Painel de Metas: a planilha de vendas voltou a chegar',
      'O envio automático da planilha voltou a funcionar.');
  }
}

// O histórico inteiro, para rodar uma vez na instalação ou quando precisar
// recarregar tudo.
function importarHistorico() {
  abasDeVenda_().forEach(function (a) { enviarAba_(a.nome); });
}

// Diagnóstico: imprime no log o nome de toda aba da planilha e quais foram
// reconhecidas como aba de venda.
function listarAbas() {
  const todas = SpreadsheetApp.getActiveSpreadsheet().getSheets()
    .map(function (a) { return a.getName(); });
  console.log('Abas da planilha: ' + todas.join(' | '));
  console.log('Reconhecidas como venda: ' + abasDeVenda_().map(function (a) { return a.nome; }).join(' | '));
}

function instalar() {
  chave_();
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'enviarVendasAtuais'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('enviarVendasAtuais').timeBased().everyMinutes(15).create();
  enviarVendasAtuais();
}
