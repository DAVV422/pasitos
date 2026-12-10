-- HU-M204: sacar a una persona del evento. Sacar = `estado = 'cancelado'` y `sacado_at`: todo lo
-- que ya revisa `cancelado` (puerta, enlace) sigue funcionando, y se distingue de *Quitar de la
-- lista*. El estado anterior queda en la bitácora (`asistente.sacar`) para volver a admitir.
ALTER TABLE "asistentes" ADD COLUMN "sacado_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "asistentes" ADD COLUMN "sacado_por" uuid;--> statement-breakpoint
ALTER TABLE "asistentes" ADD COLUMN "sacado_motivo" text;--> statement-breakpoint
ALTER TABLE "asistentes" ADD CONSTRAINT "asistentes_sacado_por_usuarios_id_fk" FOREIGN KEY ("sacado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asistentes" ADD CONSTRAINT "asistentes_sacado" CHECK (("asistentes"."sacado_at" is null and "asistentes"."sacado_por" is null and "asistentes"."sacado_motivo" is null) or ("asistentes"."sacado_at" is not null and "asistentes"."sacado_por" is not null and char_length("asistentes"."sacado_motivo") between 5 and 300));--> statement-breakpoint
-- Para la A12: las personas sacadas de un evento (pocas) se buscan en cada registro.
CREATE INDEX "asistentes_sacados" ON "asistentes" USING btree ("evento_id") WHERE "sacado_at" is not null;--> statement-breakpoint
-- HU-M204 §4: el registro se permite aunque el correo sea el de una persona sacada (y llega una
-- A12): la cuenta sacada deja de ocupar el correo. Al volver a admitirla, si otra cuenta ya lo usa,
-- el API lo dice.
DROP INDEX "asistentes_email";--> statement-breakpoint
CREATE UNIQUE INDEX "asistentes_email" ON "asistentes" USING btree ("evento_id","email") WHERE "asistentes"."email" is not null and "asistentes"."origen" <> 'autoregistro' and "asistentes"."sacado_at" is null;--> statement-breakpoint
-- HU-M204 §4: A12, alguien se registra de nuevo con el correo, el teléfono o el carnet de una
-- persona sacada.
ALTER TABLE "alertas" DROP CONSTRAINT "alertas_tipo";--> statement-breakpoint
ALTER TABLE "alertas" ADD CONSTRAINT "alertas_tipo" CHECK ("alertas"."tipo" in ('A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12', 'no_fui_yo', 'foto_inapropiada'));
