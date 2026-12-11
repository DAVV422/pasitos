-- La hora de fin de una actividad de la agenda es opcional (una pausa, una feria sin hora de cierre).
ALTER TABLE "actividades" ALTER COLUMN "fin_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "actividades" DROP CONSTRAINT "actividades_fechas";--> statement-breakpoint
ALTER TABLE "actividades" ADD CONSTRAINT "actividades_fechas" CHECK ("actividades"."fin_at" is null or "actividades"."fin_at" > "actividades"."inicio_at");
