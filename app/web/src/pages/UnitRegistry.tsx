import { useEffect, useState } from "react";
import { api, errorMessage } from "../lib/api";
import { FundPicker } from "../components/FundPicker";
import { Banner } from "../components/Banner";
import { Card, DataTable, PageHeader, Pill, StatGrid } from "../components/ui";
import { useAuth } from "../auth/AuthContext";

interface Holder {
  id: number;
  holder_name: string;
  holder_type: string;
  registry_type: "demat_bo" | "e_certificate";
  tax_id: string | null;
  units_held: string;
  kyc_status: string | null;
  cdbl_bo_id: string | null;
  certificate_count: string;
  fund_code: string;
  amc_name: string;
}

interface Certificate {
  certificate_number: string;
  folio_number: string;
  distinctive_from: string;
  distinctive_to: string;
  units: string;
  holder_name: string;
  fund_code: string;
  status: string;
}

type Tab = "demat_bo" | "e_certificate";

export default function UnitRegistry() {
  const { has } = useAuth();
  const [fundId, setFundId] = useState<number | null>(null);
  const [holders, setHolders] = useState<Holder[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [tab, setTab] = useState<Tab>("demat_bo");
  const [notice, setNotice] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isCustodian = has("custodian_ops", "custodian_manager");

  async function reload() {
    const [h, c] = await Promise.all([
      api.get<{ holders: Holder[] }>("/units/holders"),
      api.get<{ certificates: Certificate[] }>("/units/certificates"),
    ]);
    setHolders(h.holders);
    setCertificates(c.certificates);
  }

  useEffect(() => {
    reload().catch((e) => setError(errorMessage(e)));
  }, []);

  async function addHolder(kycStatus: "verified" | "pending") {
    if (fundId === null) return;
    setNotice(null);
    setRefusal(null);
    setError(null);
    setBusy(true);

    const suffix = String(Date.now()).slice(-5);
    try {
      await api.post("/units/holders", {
        fundId,
        holderName: `${tab === "demat_bo" ? "Demat" : "Certificate"} Investor ${suffix}`,
        holderType: "individual",
        registryType: tab,
        taxId: `TIN-${suffix}`,
        kycStatus,
      });
      await reload();
      setNotice(
        kycStatus === "verified"
          ? "Holder created with KYC verified. Ready to subscribe."
          : "Holder created with KYC pending. Subscription will be refused.",
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function subscribeHolder(holderId: number) {
    setNotice(null);
    setRefusal(null);
    setError(null);
    setBusy(true);
    try {
      const r = await api.post<{
        unitsHeld: number;
        certificate: { certificateNumber: string; distinctiveFrom: number; distinctiveTo: number } | null;
      }>("/units/subscribe", { holderId, units: 25000, pricePerUnit: 10.5 });

      await reload();
      setNotice(
        r.certificate
          ? `Units issued. Certificate ${r.certificate.certificateNumber} covering distinctive numbers ${r.certificate.distinctiveFrom.toLocaleString()}–${r.certificate.distinctiveTo.toLocaleString()}.`
          : `Units issued into the CDBL BO registry. Holder balance ${r.unitsHeld.toLocaleString()}.`,
      );
    } catch (e) {
      // A KYC refusal is the control working, not a failure of the app.
      setRefusal(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const shown = holders.filter((h) => h.registry_type === tab);
  const totalUnits = holders.reduce((s, h) => s + Number(h.units_held), 0);
  const dematUnits = holders
    .filter((h) => h.registry_type === "demat_bo")
    .reduce((s, h) => s + Number(h.units_held), 0);
  const certUnits = totalUnits - dematUnits;

  return (
    <>
      <PageHeader
        eyebrow="Unit Registry"
        title="Unit holders and issuance"
        subtitle="Two registries: dematerialised holdings mapped to CDBL beneficial owner accounts, and e-certificate holdings for non-BO investors."
        rules={["BSEC Mutual Fund Rules 2025"]}
      />

      <StatGrid
        stats={[
          { key: "Unit holders", value: holders.length.toLocaleString(), tone: "accent" },
          { key: "Units outstanding", value: totalUnits.toLocaleString() },
          { key: "Dematerialised (BO)", value: dematUnits.toLocaleString(), hint: "CDBL mapped" },
          {
            key: "E-certificate (non-BO)",
            value: certUnits.toLocaleString(),
            hint: `${certificates.length} certificate(s)`,
            tone: "gold",
          },
        ]}
      />

      {error && <Banner tone="bad" onDismiss={() => setError(null)}>{error}</Banner>}
      {refusal && (
        <Banner tone="warn" onDismiss={() => setRefusal(null)}>
          Refused by the registry — {refusal}
        </Banner>
      )}
      {notice && <Banner tone="good" onDismiss={() => setNotice(null)}>{notice}</Banner>}

      <Card>
        <div className="tabs">
          <button className={tab === "demat_bo" ? "active" : ""} onClick={() => setTab("demat_bo")}>
            Dematerialised · CDBL BO
          </button>
          <button
            className={tab === "e_certificate" ? "active" : ""}
            onClick={() => setTab("e_certificate")}
          >
            E-certificate · non-BO
          </button>
        </div>

        {isCustodian && (
          <div className="toolbar">
            <FundPicker value={fundId} onChange={setFundId} />
            <button className="btn" onClick={() => addHolder("verified")} disabled={busy}>
              Add KYC-verified holder
            </button>
            <button className="btn btn-ghost" onClick={() => addHolder("pending")} disabled={busy}>
              Add holder with KYC pending
            </button>
          </div>
        )}

        <DataTable
          spec={{
            id: tab,
            label: "Holders",
            columns: [
              { key: "holder_name", label: "Holder", kind: "primary" },
              { key: "fund_code", label: "Fund", kind: "mono" },
              { key: "tax_id", label: "TIN", kind: "mono" },
              {
                key: "reference",
                label: tab === "demat_bo" ? "CDBL BO account" : "Certificates",
                kind: "mono",
              },
              { key: "units_held", label: "Units", kind: "num" },
              { key: "kyc", label: "KYC" },
              { key: "action", label: "" },
            ],
            rows: shown.map((h) => ({
              holder_name: h.holder_name,
              fund_code: h.fund_code,
              tax_id: h.tax_id ?? "—",
              reference:
                tab === "demat_bo" ? h.cdbl_bo_id ?? "not mapped" : `${h.certificate_count} issued`,
              units_held: Number(h.units_held),
              kyc: (
                <Pill tone={h.kyc_status === "verified" ? "good" : "warn"}>
                  {h.kyc_status ?? "none"}
                </Pill>
              ),
              action: isCustodian ? (
                <button
                  className="btn btn-sm"
                  onClick={() => subscribeHolder(h.id)}
                  disabled={busy}
                >
                  Subscribe 25,000
                </button>
              ) : (
                ""
              ),
            })),
          }}
        />
      </Card>

      {tab === "e_certificate" && (
        <Card title="Issued certificates" hint="Distinctive numbers run contiguously per fund">
          <DataTable
            spec={{
              id: "certs",
              label: "Certificates",
              columns: [
                { key: "certificate_number", label: "Certificate", kind: "mono" },
                { key: "folio_number", label: "Folio", kind: "mono" },
                { key: "holder_name", label: "Holder", kind: "primary" },
                { key: "fund_code", label: "Fund", kind: "mono" },
                { key: "range", label: "Distinctive numbers", kind: "mono" },
                { key: "units", label: "Units", kind: "num" },
                { key: "state", label: "Status" },
              ],
              rows: certificates.map((c) => ({
                certificate_number: c.certificate_number,
                folio_number: c.folio_number,
                holder_name: c.holder_name,
                fund_code: c.fund_code,
                range: `${Number(c.distinctive_from).toLocaleString()}–${Number(c.distinctive_to).toLocaleString()}`,
                units: Number(c.units),
                state: <Pill tone={c.status === "active" ? "good" : "neutral"}>{c.status}</Pill>,
              })),
            }}
          />
        </Card>
      )}
    </>
  );
}
