import { Policy } from "@/components/policy";

export const metadata = {
  title: "Terms of use · Nexus Creatives",
  description:
    "The pilot’s terms for requesting prints, reviewing artwork, giving approval and running a shop.",
};

export default function Terms() {
  return (
    <Policy
      page="terms"
      summary="Nexus Creatives helps customers and print shops agree on a file before printing. Your chosen shop handles the quote, printing, payment and delivery."
      sections={[
        [
          "orders",
          "Placing an order",
          "Provide accurate contact details and print instructions. A request starts a conversation with the shop. Confirm the quote, deadlines, delivery charges, cancellation terms and any deposit directly with the shop before authorising work.",
        ],
        [
          "files",
          "Artwork and permissions",
          "Only submit files you are authorised to share, edit and print. You give the shop and the service permission to store, display and process them for this job. You keep any rights you already hold in your files. Agree with the shop how you may use any new design it creates.",
          "Keep your original files. Do not upload sensitive personal information, unlawful content, malicious files or material that infringes someone else’s rights.",
        ],
        [
          "proofs",
          "Proofs and approval",
          "Anyone with the unused link can claim the order, view its files and approve printing. Keep it private. Open it once in a trusted browser and bookmark the order page. A cookie lets you return in that browser for up to seven days from submission. Clearing cookies can end access early.",
          "Check the latest proof carefully, including names, spelling, dimensions, material and quantity. Request changes if anything is wrong. Screen colours may differ from the printed result. Ask for a physical sample if colour accuracy matters.",
          "Only approve an order if you have authority to do so. Select Approve for production and then Confirm approval to authorise printing of that specific file with the displayed specifications. Contact the shop immediately if you spot an error afterwards. Printing may already have started. Changed specifications require a new proof and approval before production.",
        ],
        [
          "staff",
          "Shop responsibilities",
          "Give each team member a separate login and grant only the access they need. Send invitations privately and remove access when staff leave. Protect sign-in codes and accounts. Keep customer information confidential and explain how long you will retain job records.",
          "The service records approval from the browser that claimed the order. It cannot verify who used that browser. Independently confirm the customer’s identity before a costly print run. Print only the approved version.",
        ],
        [
          "trial",
          "Pilot limits and billing",
          "The pilot supports small jobs. Upload up to 3 MiB of files per submission. The pilot shares a 300 MiB file limit across shops. Availability may change and access may pause when a trial ends or limits are reached. Download any approvals or records you need to keep.",
          "The advertised shop plan prices are indicative. This pilot does not automatically bill shops or collect customer payments. Payment entries record transactions handled separately by the shop.",
        ],
        [
          "contact",
          "Help and disputes",
          "For order questions, missed deliveries, cancellations, refunds or corrections, email the shop using the address on its portal. Include the order reference. Never send your private order link. These terms do not limit rights you have under applicable law.",
        ],
      ]}
    />
  );
}
