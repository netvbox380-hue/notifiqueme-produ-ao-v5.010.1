export type DefaultFeedbackPreset = {
  segment: string;
  key: string;
  label: string;
  emoji: string;
  order: number;
};

const make = (segment: string, rows: Array<[string, string, string]>): DefaultFeedbackPreset[] =>
  rows.map(([key, emoji, label], index) => ({ segment, key, emoji, label, order: index + 1 }));

export const DEFAULT_FEEDBACK_PRESETS: DefaultFeedbackPreset[] = [
  ...make("generic", [["liked","👍","Gostei"],["interested","✅","Tenho interesse"],["question","❓","Tenho uma dúvida"],["not_interested","✖️","Não tenho interesse"],["problem","⚠️","Tive problema"]]),
  ...make("streaming", [["liked","👍","Gostei"],["disliked","👎","Não gostei"],["renew","🔁","Vou renovar"],["no_renew","⛔","Não vou renovar"],["problem","⚠️","Tive problema"]]),
  ...make("oficina", [["authorize","✅","Autorizo o serviço"],["quote","💰","Quero saber o valor"],["schedule","📅","Quero agendar"],["decline","❌","Não autorizo"],["problem","⚠️","Tive problema"]]),
  ...make("barbearia", [["schedule","📅","Quero agendar"],["confirm","✅","Confirmo o horário"],["reschedule","🔄","Quero remarcar"],["cancel","❌","Quero cancelar"],["liked","⭐","Gostei"]]),
  ...make("salao", [["schedule","📅","Quero agendar"],["confirm","✅","Confirmo o horário"],["reschedule","🔄","Quero remarcar"],["cancel","❌","Quero cancelar"],["liked","⭐","Gostei"]]),
  ...make("clinica", [["confirm","✅","Confirmo presença"],["reschedule","📅","Quero remarcar"],["cancel","❌","Não poderei comparecer"],["question","❓","Tenho uma dúvida"],["problem","⚠️","Tive problema"]]),
  ...make("odontologia", [["confirm","✅","Confirmo presença"],["reschedule","📅","Quero remarcar"],["cancel","❌","Não poderei comparecer"],["question","❓","Tenho uma dúvida"],["problem","⚠️","Tive problema"]]),
  ...make("estetica", [["schedule","📅","Quero agendar"],["confirm","✅","Confirmo o horário"],["reschedule","🔄","Quero remarcar"],["question","❓","Tenho uma dúvida"],["liked","⭐","Gostei do resultado"]]),
  ...make("academia", [["interested","💪","Quero participar"],["trial","🎟️","Quero uma aula experimental"],["info","ℹ️","Quero mais informações"],["not_interested","❌","Não tenho interesse"],["problem","⚠️","Tive problema"]]),
  ...make("restaurante", [["order","🍽️","Quero pedir"],["menu","📋","Ver cardápio"],["delivery","🚚","Consultar entrega"],["liked","⭐","Gostei"],["problem","⚠️","Tive problema"]]),
  ...make("loja", [["interested","🛍️","Quero aproveitar"],["reserve","📦","Quero reservar"],["info","ℹ️","Quero mais informações"],["not_interested","❌","Não tenho interesse"],["problem","⚠️","Tive problema"]]),
  ...make("escola", [["confirm","✅","Confirmo recebimento"],["participate","🙋","Vou participar"],["question","❓","Tenho uma dúvida"],["cannot_attend","❌","Não poderei participar"],["problem","⚠️","Tive problema"]]),
];
