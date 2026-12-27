-- T-M401: con qué formato se armó el contenido de cada lote. La 1 omitía el QR firmado; los lotes que
-- ya existen se siguen verificando con ella. El sellador arma los nuevos con la 2.
ALTER TABLE "lotes" ADD COLUMN "version_contenido" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_version_contenido" CHECK ("lotes"."version_contenido" in (1, 2));
