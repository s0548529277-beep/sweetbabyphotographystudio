import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getWhatsAppInboxSummary } from "@/lib/admin-whatsapp.functions";

/** Live WhatsApp inbox summary (waiting conversations + latest ones) for the sidebar badge and the admin home card. Admin pages only. */
export function useWhatsAppInbox() {
  const fetchSummary = useServerFn(getWhatsAppInboxSummary);
  return useQuery({
    queryKey: ["whatsapp-inbox-summary"],
    queryFn: () => fetchSummary({}),
    refetchInterval: 20000,
    staleTime: 10000,
  });
}
