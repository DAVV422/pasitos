-- T-M412: los lotes que se publican al cerrar el evento, para que cualquiera verifique el reporte (HU-403).
ALTER TABLE lotes ADD COLUMN archivo_sha256 text;
--> statement-breakpoint
ALTER TABLE lotes ADD CONSTRAINT lotes_archivo_sha256 CHECK (archivo_sha256 ~ '^[0-9a-f]{64}$');
--> statement-breakpoint
-- D60: 'completo', con los movimientos; 'hojas', solo sus hashes, si hubo menos de 30 personas. Se decide
-- una vez, al publicar: anular un check-in después no cambia lo que ya se publicó.
ALTER TABLE eventos ADD COLUMN lotes_publicados text;
--> statement-breakpoint
ALTER TABLE eventos ADD CONSTRAINT eventos_lotes_publicados CHECK (lotes_publicados IN ('completo', 'hojas'));
