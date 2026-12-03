import { auth } from "@/auth";
import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";

const SAFE_ID = process.env.SAFE_ID;

export const POST = auth(async function POST(req) {
  if (!req.auth) {
    return NextResponse.json({ message: "Not authenticated" }, { status: 401 });
  } else if (req.auth.user?.type !== "ADMIN") {
    return NextResponse.json({ message: "Only admins can add safe balance" }, { status: 403 });
  }

  if (!SAFE_ID) {
    console.error("SAFE_ID is not set in the environment");
    return NextResponse.json({ message: "Server misconfiguration" }, { status: 500 });
  }

  const userId = req.auth.user.id;

  const body = await req.json();
  const { balance } = body;

  if (balance === undefined || balance === null || balance === "") {
    return NextResponse.json({ message: "Missing required fields" }, { status: 400 });
  }

  const amount = Math.round(Number.parseFloat(balance) * 100);

  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ message: "Amount must be a positive number." }, { status: 400 });
  }

  try {
    await prisma.$transaction([
      prisma.safe.upsert({
        where: { id: SAFE_ID },
        update: {
          balance: { increment: amount },
          last_updated: new Date(),
        },
        create: {
          id: SAFE_ID,
          balance: amount,
        },
      }),
      prisma.safeTransaction.create({
        data: {
          amount,
          type: "CARREGAR",
          safe: { connect: { id: SAFE_ID } },
          handler: { connect: { id: userId } },
        },
      }),
    ]);

    return NextResponse.json({ message: "Balance added successfully" }, { status: 200 });
  } catch (error) {
    console.error("Error adding safe balance:", error);
    return NextResponse.json({ message: "Error adding safe balance" }, { status: 500 });
  }
});