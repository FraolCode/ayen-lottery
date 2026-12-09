
export const demoTickets = [
  {
    id: "AYN-2026-00125",
    contest: "Mega Jackpot",
    number: "027",
    prize: "1,000,000 ETB",
    purchasedAt: "Dec 08, 2026",
    status: "ACTIVE",
  },
  {
    id: "AYN-2026-00126",
    contest: "Mega Jackpot",
    number: "348",
    prize: "1,000,000 ETB",
    purchasedAt: "Dec 08, 2026",
    status: "ACTIVE",
  },
  {
    id: "AYN-2026-00089",
    contest: "Weekly Fortune",
    number: "105",
    prize: "250,000 ETB",
    purchasedAt: "Dec 04, 2026",
    status: "WON",
  },
  {
    id: "AYN-2026-00042",
    contest: "Lucky Stars",
    number: "218",
    prize: "100,000 ETB",
    purchasedAt: "Dec 01, 2026",
    status: "COMPLETED",
  },
];

export const demoWallet = {
  balance: 2500,
  currency: "ETB",
  transactions: [
    {
      id: 1,
      title: "Wallet deposit",
      description: "Demo transaction",
      amount: 3000,
      type: "CREDIT",
      date: "Dec 08, 2026",
    },
    {
      id: 2,
      title: "Lottery ticket purchase",
      description: "Mega Jackpot",
      amount: 500,
      type: "DEBIT",
      date: "Dec 08, 2026",
    },
    {
      id: 3,
      title: "Prize credited",
      description: "Weekly Fortune",
      amount: 1000,
      type: "CREDIT",
      date: "Dec 05, 2026",
    },
    {
      id: 4,
      title: "Lottery ticket purchase",
      description: "Weekly Fortune",
      amount: 1000,
      type: "DEBIT",
      date: "Dec 04, 2026",
    },
  ],
};

export const demoProfile = {
  firstName: "Demo",
  lastName: "User",
  telegramUsername: "@demo_user",
  telegramId: "Not connected",
  phone: "Not provided",
  joinedAt: "December 2026",
};
