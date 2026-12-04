import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { serializableTx, isWriteConflict } from "@/lib/serializable_tx";

const SAFE_ID = process.env.SAFE_ID;

class WithdrawError extends Error {}

export const POST = auth(async function POST(req) {
  if (!req.auth || req.auth.user?.type !== "ADMIN") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 403 });
  }

   const handlerId = req.auth.user.id;

  const body = await req.json();
  const { balance } = body;

  const amount = Math.round(Number.parseFloat(balance) * 100);

  if (balance === undefined || balance === null || balance === "") {
    return NextResponse.json({ message: "Missing required fields" }, { status: 400 });
  }

  if (amount === 0 || amount < 0) {
    return NextResponse.json({ message: "Amount must be a positive number." }, { status: 400 });
  }

  try {
    await serializableTx(async (tx) => {
      const safe = await tx.safe.findUnique({ where: { id: SAFE_ID } });
      if (!safe) throw new WithdrawError("Cofre não encontrado.");

      // Somatório de saldos dos utilizadores
      const { _sum } = await tx.user.aggregate({ _sum: { balance: true } });
      const totalUsersBalance = _sum.balance ?? 0;

      // Saldo máximo permitido para retirar (sem afetar o dinheiro reservado aos users)
      const maxSpendable = safe.balance - totalUsersBalance;

      if (amount > maxSpendable) {
        throw new WithdrawError(
          `Não podes retirar mais do que a liquidez disponível (${(maxSpendable / 100).toFixed(2)}€). O restante dinheiro pertence aos utilizadores.`
        );
      }

      await tx.safe.update({
        where: { id: safe.id },
        data: {
          balance: { decrement: amount },
          last_updated: new Date(),
        },
      });

      await tx.safeTransaction.create({
        data: {
          amount,
          type: "RETIRAR",
          safe: { connect: { id: safe.id } },
          handler: { connect: { id: handlerId } },
        },
      });
    });

    return NextResponse.json({ message: "Balance subtracted successfully" }, { status: 200 });
  } catch (error) {
    if (error instanceof WithdrawError) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }
    if (isWriteConflict(error)) {
      return NextResponse.json(
        { message: "Operação em conflito, tenta novamente." },
        { status: 409 }
      );
    }
    console.error("Error subtracting safe balance:", error);
    return NextResponse.json({ message: "Error subtracting safe balance" }, { status: 500 });
  }
});