import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';

interface LegalPageProps {
  kind: 'terms' | 'privacy';
}

const content = {
  terms: {
    title: 'Ketentuan Penggunaan',
    description:
      'Dokumen ini masih berupa placeholder untuk fondasi MVP. Versi final akan ditinjau sebelum rilis produksi.',
    sections: [
      {
        title: '1. Penggunaan platform',
        body: 'Platform digunakan untuk mengelola event, peserta, registrasi, dan kehadiran. Pengguna penyelenggara wajib memberikan informasi yang akurat dan menjaga kerahasiaan akun.',
      },
      {
        title: '2. Akun dan moderasi',
        body: 'Akun penyelenggara baru berstatus pending sampai disetujui admin. Platform dapat menolak atau menangguhkan akun yang melanggar ketentuan.',
      },
      {
        title: '3. Data peserta',
        body: 'Penyelenggara bertanggung jawab memastikan data peserta dikumpulkan dan digunakan sesuai persetujuan serta hukum yang berlaku.',
      },
    ],
  },
  privacy: {
    title: 'Kebijakan Privasi',
    description:
      'Kebijakan privasi final akan disusun bersama legal sebelum peluncuran. Placeholder ini menjelaskan prinsip awal pengolahan data.',
    sections: [
      {
        title: '1. Data yang dikumpulkan',
        body: 'Kami mengumpulkan data akun penyelenggara dan data peserta seminimal mungkin untuk menjalankan event, registrasi, serta check-in.',
      },
      {
        title: '2. Keamanan dan retensi',
        body: 'Data disimpan dengan kontrol akses berbasis tenant, token QR di-hash, dan retensi data mengikuti kebijakan yang akan ditetapkan.',
      },
      {
        title: '3. Hak peserta',
        body: 'Peserta dapat menghubungi penyelenggara untuk meminta akses, koreksi, atau penghapusan data sesuai kebijakan yang berlaku.',
      },
    ],
  },
} as const;

export function LegalPage({ kind }: LegalPageProps) {
  const page = content[kind];

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <Badge variant="warning">Draft legal</Badge>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">{page.title}</h1>
      <p className="mt-2 text-base leading-7 text-slate-600">{page.description}</p>

      <Card className="mt-8 divide-y divide-slate-100">
        {page.sections.map((section) => (
          <section key={section.title} className="p-6">
            <h2 className="text-base font-semibold text-slate-900">{section.title}</h2>
            <p className="mt-2 text-sm leading-7 text-slate-600">{section.body}</p>
          </section>
        ))}
      </Card>
    </div>
  );
}
