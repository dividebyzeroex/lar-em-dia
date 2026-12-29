// Pedido expresso: depois de escolher a diarista, a cliente conta o que não muda o preço.
import { useState } from "react";
import { toast } from "sonner";
import { ClipboardList } from "lucide-react";
import { QuestionField } from "@/components/lar/RequestDetails";
import { Button } from "@/components/lar/ui";
import { addRequestDetails } from "@/lib/market";
import { laterNotes, laterQuestions, serviceGuide, type Answers } from "@/lib/serviceDetails";

export function LaterDetailsCard({ requestId, serviceId, notes, pro, onSaved }: { requestId: string; serviceId: string; notes: string; pro: string; onSaved: () => void }) {
  const questions = laterQuestions(serviceGuide({ id: serviceId, description: "" }), notes);
  const [answers, setAnswers] = useState<Answers>({});
  const [saving, setSaving] = useState(false);
  const [hidden, setHidden] = useState(false);
  if (questions.length === 0 || hidden) return null;

  const save = async () => {
    const lines = laterNotes(questions, answers);
    if (!lines) return void toast("Toque em uma opção em cada pergunta.");
    setSaving(true);
    const result = await addRequestDetails(requestId, lines);
    setSaving(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success(`Pronto! ${pro} já vê.`);
    onSaved();
  };

  return (
    <section className="card-lar flex flex-col gap-3 p-4" aria-labelledby="conte-mais">
      <h2 id="conte-mais" className="flex items-center gap-2 text-[20px] font-extrabold">
        <ClipboardList className="size-6 shrink-0 text-primary" aria-hidden="true" /> Conte mais para {pro}
      </h2>
      <p className="text-[16px]">O preço não muda. Isto só ajuda {pro} a chegar preparada.</p>
      {questions.map((question) => (
        <QuestionField key={question.id} question={question} answers={answers} onChange={setAnswers} />
      ))}
      <Button client variant="success" sending={saving} onClick={() => void save()}>
        Enviar para {pro}
      </Button>
      <button type="button" onClick={() => setHidden(true)} className="min-h-11 text-[16px] font-extrabold text-stone underline underline-offset-4">
        Agora não
      </button>
    </section>
  );
}
