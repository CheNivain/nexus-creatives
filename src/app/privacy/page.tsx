import { Policy } from "@/components/policy";

export const metadata = {
  title: "Privacy policy · Nexus Creatives",
  description:
    "How the print shop pilot handles order details, artwork, staff accounts and privacy requests.",
};

export default function Privacy() {
  return (
    <Policy
      page="privacy"
      summary="Your print shop uses Nexus Creatives to prepare your order, collect feedback and record the file you approve. You can place an order without a customer account."
      sections={[
        [
          "orders",
          "Your order details",
          "The shop collects your name, email, mobile number, brief and print specifications. Depending on the job, you may provide a company name, delivery address, artwork, reference files and comments. Only share what the shop needs. Leave out identity documents, passwords, full card details and sensitive personal information.",
          "The service records proof versions, changes, your approval statement, the approved file and specifications, and when you approved them. The shop can also record quotations, invoices, payments and receipts to manage billing and resolve questions about an order.",
        ],
        [
          "access",
          "Private links and cookies",
          "Anyone with the unused link can claim the order, read the details, download files and approve printing. Keep the link private and use a browser only you can access. Choosing Track request or Open order claims the order and uses up the link.",
          "Bookmark the order page after opening it. A cookie for that order lets you return in the same browser for up to seven days from submission. Clearing cookies or closing a private browsing session can end access early. If someone else may have the link or access to that browser, contact the shop promptly to revoke access.",
        ],
        [
          "staff",
          "Staff accounts",
          "For shop owners and staff, the service stores contact details, invitations, roles and sign-in records to manage access. The shop’s portal displays the business details and contact information the owner chooses to publish.",
          "Staff sign in with a one-time PIN sent by Cloudflare Access to their email, or with Google or Apple where enabled. The provider verifies the sign-in and shares an account identifier, email address and any profile details you authorise. These sign-in methods are for shop accounts only.",
        ],
        [
          "sharing",
          "Who can see the data",
          "The shop’s administrators manage orders and billing. Assigned designers see the jobs they work on. Production staff can access approved work. The service operator handles account administration, security and technical support.",
          "Netlify hosts the application. Cloudflare provides backend processing and data storage. These services may process information outside Sri Lanka. If you contact the shop through WhatsApp, email or another website, that service’s own privacy practices also apply.",
        ],
        [
          "security",
          "Security and storage",
          "The service encrypts stored order records and files, checks access by role and uses expiring file links. It processes IP addresses to limit repeated attempts and records activity, timestamps and a shortened hash of the source address for security checks.",
          "Cookies also keep staff signed in and remember their selected shop. Browser storage remembers display preferences. The pilot does not use advertising cookies.",
        ],
        [
          "retention",
          "How long records stay",
          "The seven-day access limit only closes the guest’s access. The shop may still need the order, artwork, approvals and financial records for fulfilment, disputes or legal obligations. The pilot has no automatic deletion schedule for those records. Ask the shop how long it plans to keep your files before uploading them.",
        ],
        [
          "contact",
          "Questions and requests",
          "Email the address listed on the shop’s order portal to ask about access, correction, deletion or a privacy concern. Include the order reference and a description of your request. Keep order links and staff sign-in codes out of the message.",
          "The shop may need to verify your identity and retain certain records to meet legal obligations. Staff can ask their shop administrator to raise service or account requests with the pilot operator.",
        ],
      ]}
    />
  );
}
