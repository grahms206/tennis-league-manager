CREATE TABLE "user_players" (
	"user_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_players_user_id_player_id_pk" PRIMARY KEY("user_id","player_id")
);
--> statement-breakpoint
ALTER TABLE "user_players" ADD CONSTRAINT "user_players_user_id_app_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_players" ADD CONSTRAINT "user_players_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_players_player_id_index" ON "user_players" USING btree ("player_id");--> statement-breakpoint
-- Carry over each login's existing player
INSERT INTO "user_players" (user_id, player_id) SELECT id, player_id FROM "app_users" WHERE player_id IS NOT NULL;--> statement-breakpoint
-- No policies, like every other table: keeps it out of Supabase's public data API
ALTER TABLE "user_players" ENABLE ROW LEVEL SECURITY;
