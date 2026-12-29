"use client";

import { DeepDive } from "@/components/DeepDive";
import { Feed } from "@/components/Feed";
import { RecommendationReason } from "@/components/RecommendationReason";
import { UserModel } from "@/components/UserModel";
import { useFeedAudit } from "@/hooks/useFeedAudit";
import { useFeedSession } from "@/hooks/useFeedSession";

export default function Home() {
  const session = useFeedSession();
  const audit = useFeedAudit(session.interactions);

  return (
    <main className="min-h-screen bg-neutral-950 text-white p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <section className="md:col-span-2 bg-neutral-900 rounded-2xl p-6">
            <h1 className="text-3xl font-bold mb-2">Algorithm Mirror</h1>
            <p className="text-neutral-400 mb-6">
              A transparent social feed that shows how your actions shape
              recommendations.
            </p>

            <Feed
              loading={session.loadingFeed}
              error={session.error}
              post={session.currentPost}
              position={session.interactions.length + 1}
              catalogSize={session.catalogSize}
              actionsDisabled={session.loadingAction}
              onAction={session.act}
            />
          </section>

          <aside className="bg-neutral-900 rounded-2xl p-6 space-y-6 md:self-start">
            <UserModel profile={session.profile} />
            <RecommendationReason reason={session.reason} />
          </aside>
        </div>

        {/* New served post => fresh panel state (see DeepDive). */}
        <DeepDive
          key={session.servedTrace?.interaction_count ?? "loading"}
          trace={session.servedTrace}
          audit={audit}
        />
      </div>
    </main>
  );
}
