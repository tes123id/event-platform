import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';
import { useBranding } from '../../branding/BrandingProvider';

interface LegalPageProps {
  kind: 'terms' | 'privacy';
}

const content = {
  terms: {
    title: 'Ketentuan Penggunaan',
    description:
      'Dengan menggunakan EventPlatform, penyelenggara dan peserta menyetujui ketentuan berikut. Dokumen ini dapat diperbarui seiring perkembangan layanan.',
    sections: [
      {
        title: '1. Penggunaan platform',
        body: 'Platform digunakan untuk mengelola event, peserta, registrasi, tiket QR, dan kehadiran. Pengguna wajib memberikan informasi yang akurat, menjaga kerahasiaan akun, dan tidak menyalahgunakan data peserta.',
      },
      {
        title: '2. Akun dan moderasi',
        body: 'Akun penyelenggara baru berstatus pending sampai disetujui Super Admin. Platform dapat menolak, menangguhkan, atau mengaktifkan kembali akun yang melanggar ketentuan atau merugikan pengguna lain.',
      },
      {
        title: '3. Data peserta',
        body: 'Penyelenggara bertanggung jawab memastikan data peserta dikumpulkan dan digunakan sesuai persetujuan serta hukum yang berlaku. Data peserta tidak boleh dibagikan kepada pihak lain tanpa dasar yang sah.',
      },
      {
        title: '4. Tiket dan check-in',
        body: 'QR tiket bersifat pribadi dan dapat dicabut/diterbitkan ulang oleh penyelenggara. Check-in hanya sah jika diverifikasi backend. Pemalsuan tiket atau penyalahgunaan akses operator dapat menyebabkan pemblokiran akun.',
      },
      {
        title: '5. Batasan layanan',
        body: 'Layanan disediakan sebagaimana adanya. Penyelenggara tetap bertanggung jawab atas operasional event, termasuk keamanan lokasi, komunikasi peserta, dan kepatuhan terhadap peraturan setempat.',
      },
    ],
  },
  privacy: {
    title: 'Kebijakan Privasi',
    description:
      'Kami mengolah data seminimal mungkin untuk menjalankan registrasi, tiket, dan check-in event. Kebijakan ini menjelaskan prinsip pengolahan data pada platform.',
    sections: [
      {
        title: '1. Data yang dikumpulkan',
        body: 'Kami mengumpulkan data akun penyelenggara (nama, email, password hash), data organisasi, data event, serta data peserta yang diisi pada form registrasi. Data teknis seperti IP dan user-agent dicatat untuk keamanan dan audit.',
      },
      {
        title: '2. Penggunaan data',
        body: 'Data digunakan untuk autentikasi, registrasi, penerbitan tiket QR, verifikasi kehadiran, laporan event, moderasi, dan pencegahan penyalahgunaan. Data tidak dijual kepada pihak ketiga.',
      },
      {
        title: '3. Keamanan dan retensi',
        body: 'Akses dibatasi per tenant. Password di-hash dengan Argon2id, token QR disimpan sebagai hash/ciphertext, dan sesi dapat dicabut. Retensi data mengikuti kebutuhan operasional dan kebijakan penyelenggara.',
      },
      {
        title: '4. Hak peserta',
        body: 'Peserta dapat menghubungi penyelenggara untuk meminta akses, koreksi, atau penghapusan data sesuai kebijakan yang berlaku dan kewajiban hukum penyelenggara.',
      },
      {
        title: '5. Kontak',
        body: 'Pertanyaan tentang privasi dapat disampaikan melalui kontak support yang tercantum pada platform atau penyelenggara event terkait.',
      },
    ],
  },
} as const;

export function LegalPage({ kind }: LegalPageProps) {
  const { platformName } = useBranding();
  const page = content[kind];
  const description = page.description.replaceAll('EventPlatform', platformName);

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <Badge variant="brand">Ketentuan platform</Badge>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">{page.title}</h1>
      <p className="mt-2 text-base leading-7 text-slate-600">{description}</p>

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
