-- =============================================================================
-- Migration: 20261129100000_enqueue_status_pdf_on_conflict.sql
-- Descrição: Estende o gatilho da fila `status_pdf_queue` para enfileirar a
--            semana também quando `needs_reassignment` muda (além de `status`),
--            mantendo anti-duplicidade para semanas ainda não processadas.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.fn_enqueue_status_pdf()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF (OLD.status IS DISTINCT FROM NEW.status)
       OR (OLD.needs_reassignment IS DISTINCT FROM NEW.needs_reassignment) THEN
        IF NOT EXISTS (
            SELECT 1
              FROM public.status_pdf_queue q
             WHERE q.week_id = NEW.week_id
               AND COALESCE(q.processed, FALSE) = FALSE
        ) THEN
            INSERT INTO public.status_pdf_queue (week_id)
            VALUES (NEW.week_id);
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enqueue_status_change ON public.workbook_parts;
CREATE TRIGGER trg_enqueue_status_change
AFTER UPDATE OF status, needs_reassignment ON public.workbook_parts
FOR EACH ROW
EXECUTE FUNCTION public.fn_enqueue_status_pdf();
