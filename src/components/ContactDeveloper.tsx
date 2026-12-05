import { MessageCircle, Phone } from "lucide-react";

// The developer's phone number from NEXT_PUBLIC_DEVELOPER_CONTACT, as WhatsApp and call links.
export default function ContactDeveloper({ contact }: { contact?: string }) {
  const number = (contact ?? process.env.NEXT_PUBLIC_DEVELOPER_CONTACT ?? "").trim();
  if (!number) return <span>Please contact the developer.</span>;
  const digits = number.replace(/[^\d]/g, "");
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span>Contact the developer:</span>
      <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-ink underline">
        <MessageCircle className="size-3.5" /> WhatsApp {number}
      </a>
      <a href={`tel:+${digits}`} className="inline-flex items-center gap-1 font-semibold text-brand-ink underline">
        <Phone className="size-3.5" /> Call
      </a>
    </span>
  );
}
