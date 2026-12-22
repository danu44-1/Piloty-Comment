-- CreateTable
CREATE TABLE "crypto_key_record" (
    "id" SERIAL NOT NULL,
    "channelId" TEXT NOT NULL,
    "kid" INTEGER NOT NULL,
    "algorithm" TEXT NOT NULL DEFAULT 'Ed25519',
    "publicKeyHex" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "revokedSince" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crypto_key_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signed_rule_bundle" (
    "id" SERIAL NOT NULL,
    "channelId" TEXT NOT NULL,
    "kid" INTEGER NOT NULL,
    "prevSig" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "ruleCount" INTEGER NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signed_rule_bundle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crypto_key_record_channelId_status_idx" ON "crypto_key_record"("channelId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "crypto_key_record_channelId_kid_key" ON "crypto_key_record"("channelId", "kid");

-- CreateIndex
CREATE INDEX "signed_rule_bundle_channelId_id_idx" ON "signed_rule_bundle"("channelId", "id");
