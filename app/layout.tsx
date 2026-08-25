import "./globals.css";

export const metadata = {
  title: "EventGo Invitations",
  description: "Find a time everyone can make with EventGo.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
