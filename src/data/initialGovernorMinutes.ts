import { parseMarkdownToMinuteDraft } from '../lib/minutesMarkdownParser';
import type { RichDocBlock } from '../types/udoso';

export interface InitialGovernorMinuteSeed {
  id: string;
  meetingDateIso: string;
  meetingDateLabel: string;
  meetingTime: string;
  venue: string;
  chairperson: string;
  secretaryCoordinator: string;
  participantsSummary: string;
  title: string;
  blocks: RichDocBlock[];
  signatoryLeaderIds: string[];
  signOffDateText: string;
  signOffDateColor: 'blue' | 'black';
  includeSignOffDateInk: boolean;
  includeStamp: boolean;
  includeQr: boolean;
  status: 'draft' | 'final';
}

const MINUTE_1_FULL_MARKDOWN = `# MUHTASARI WA KIKAO CHA KWANZA CHA BARAZA LA MAKATIBU (NDAKI YA SAYANSI ASILIA NA HISABATI - CNMS) KUHUSU MAANDALIZI, URATIBU NA UTEKELEZAJI WA MAPOKEZI YA MWAKA WA KWANZA 2026/2027 KILICHOFANYIKA TAREHE 15 OKTOBA 2026 KATIKA OFISI YA GAVANA KUANZIA SAA 1:00 USIKU

**Tarehe:** 15 Oktoba 2026  
**Muda:** Saa 1:00 usiku  
**Mahali:** Ofisi ya Gavana, Ndaki ya Sayansi Asilia na Hisabati (CNMS)  
**Mwenyekiti wa Kikao:** Paul Elias Mashini – Gavana, UDOSO CNMS  
**Msimamizi wa Uratibu na Ufafanuzi wa Mpango wa Utekelezaji:** Michael Fabian Jibulika – Katibu Mkuu Mtendaji, UDOSO CNMS  
**Washiriki:** Wajumbe 15 wa Kamati ya Mapokezi ya Wanafunzi wa Mwaka wa Kwanza, CNMS (Wote walihudhuria).

---

## WALIOHUDHURIA:

### a) Wajumbe

1. Bw. Paul Elias Mashini - Mwenyekiti (Gavana, UDOSO CNMS)
2. Bw. / Bi. Judemarry M. Methodius - Makamu Mwenyekiti (Naibu Gavana, UDOSO CNMS)
3. Bw. Michael F. Jibulika - Katibu (Katibu Mkuu Mtendaji, UDOSO CNMS)
4. Bw. Sabato S. Magendo - Mjumbe (Katibu wa Elimu)
5. Bw. Dalin D. Mabogo - Mjumbe (Naibu Katibu wa Elimu)
6. Bi. Neema R. Katoto - Mjumbe (Katibu wa Fedha na Mikopo)
7. Bw. Japhet L. Lucas - Mjumbe (Naibu Katibu wa Fedha na Mikopo)
8. Bw. / Bi. Muzna H. Shomary - Mjumbe (Katibu wa Katiba, Sheria na Utawala Bora)
9. Bw. Bathromeo W. Kanyungu - Mjumbe (Katibu wa Michezo)
10. Bw. Robert C. Masule - Mjumbe (Katibu wa Afya, Chakula, Jinsia na Watu Wenye Mahitaji Maalumu)
11. Bi. Isabela P. Kalalika - Mjumbe (Naibu Katibu wa Afya, Chakula, Jinsia na Watu Wenye Mahitaji Maalumu)
12. Bw. Paskali E. Alex - Mjumbe (Katibu wa Miundombinu)
13. Bw. / Bi. Nkamba Dotto Nyasilu - Mualikwa (CR ED - GM)
14. Bw. Banosye Jairo Enosi - Mualikwa (Mbunge, Block 10)
15. Bw. Samson L. Bunzali - Mualikwa (Mbunge, Block 13)

### b) Udhuru

Hakuna (Wajumbe wote 15 waliokuwa wamejumuishwa katika Kamati ya Mapokezi ya Wanafunzi wa Mwaka wa Kwanza wa CNMS walihudhuria kikao).

---

## DONDOO NA 1: UTANGULIZI

**1.1** Mwenyekiti, Gavana wa UDOSO CNMS, alifungua kikao mnamo saa 1:00 usiku baada ya kuthibitisha akidi ya kikao kuwa imetimia kwa mahudhurio ya wajumbe wote 15 wa Kamati ya Mapokezi ya Wanafunzi wa Mwaka wa Kwanza wa CNMS.

**1.2** Mwenyekiti ALIWAPONGEZA wajumbe kwa utayari wao na ALIELEZA umuhimu wa maandalizi ya mapokezi ya wanafunzi wa mwaka wa kwanza kwa mwaka wa masomo 2026/2027. Alisisitiza umuhimu wa kuwepo kwa mshikamano, ushirikiano, uwajibikaji na maandalizi ya kutosha katika kuhakikisha wanafunzi wapya wanapokelewa kwa utaratibu unaostahili na kupata msaada katika hatua mbalimbali za kuanza maisha yao ya chuo.

**1.3** Mwenyekiti ALIELEZA kuwa mapokezi ya wanafunzi wapya ni jukumu linalohitaji ushirikiano wa viongozi wote, hivyo kila mjumbe alipaswa kutambua nafasi yake na kutekeleza majukumu yake kwa kujituma ili kulinda taswira na heshima ya Serikali ya Wanafunzi ya CNMS. Aidha, aliwasilisha ajenda kuu saba (7) za kikao zilizoidhinishwa kama ifuatavyo:

1. Kujadili na kupanga maandalizi ya mapokezi ya wanafunzi wa mwaka wa kwanza 2026/2027.
2. Kubainisha vituo muhimu vya mapokezi na usaidizi kwa wanafunzi wa CNMS.
3. Kujadili na kuweka utaratibu wa mgawanyo wa majukumu kwa wajumbe wa kamati.
4. Kuweka mfumo wa mahudhurio, usimamizi na uwajibikaji wa wajumbe.
5. Kujadili utaratibu wa kuwahudumia wanafunzi wanaowasili kwa nyakati tofauti, hususan wanaotumia usafiri wa SGR.
6. Kuweka utaratibu wa vikao vya tathmini ya kila siku na namna ya kushughulikia changamoto zinazojitokeza.
7. Maazimio mengine kuhusu ufanisi wa shughuli za mapokezi.

## DONDOO NA 2: MPANGO WA JUMLA WA MAANDALIZI, UTEKELEZAJI NA MGAWANYO WA VITUO SABA (7) VYA MAPOKEZI

**2.1 ILIELEZWA** na Katibu Mkuu Mtendaji mpango wa utekelezaji wa shughuli za mapokezi kwa kueleza namna ambavyo wajumbe wangehusishwa katika vituo mbalimbali vinavyohusika na huduma za awali kwa wanafunzi wapya wa CNMS. Ili kuondoa mkusanyiko usio wa lazima katika kituo kimoja na kuhakikisha wanafunzi wanapata msaada katika maeneo yote muhimu, shughuli za mapokezi zingetekelezwa kupitia vituo saba (7) vilivyobainishwa kulingana na mahitaji ya wanafunzi na mchakato wa usajili kama ifuatavyo:

### 2.1.1. Utawala Mkuu wa CNMS

Kituo hiki kilipangiwa viongozi wawili kila siku kwa mfumo wa kubadilishana majukumu. Ilielezwa kuwa mmoja wa viongozi angeweza kubaki katika kituo hicho siku inayofuata ili kumsaidia na kumwelekeza kiongozi mwingine ambaye hakuwa na uzoefu wa kutosha kuhusu taratibu na huduma zinazotolewa katika utawala. Majukumu ya viongozi katika kituo hiki yalikuwa:
- Kuwasaidia wanafunzi wa mwaka wa kwanza katika taratibu za usajili.
- Kuwaelekeza wanafunzi katika ofisi mbalimbali za utawala kulingana na mahitaji yao.
- Kuwasaidia wanafunzi kubaini ofisi zinazohusika na kutatua changamoto zao.
- Kutoa ufafanuzi wa taratibu mbalimbali za kiutawala zinazohitajika wakati wa usajili.

### 2.1.2. Stendi za SGR na Nanenane

Kituo hiki kilipangiwa kiongozi mmoja au wawili kulingana na mahitaji na ratiba ya mapokezi ya Serikali ya Wanafunzi kwa ujumla. Ratiba ya utekelezaji katika vituo hivi ingetolewa kupitia Mwenyekiti au Katibu wa Kamati ya Mapokezi ya UDOSO nzima. Wajibu wa viongozi waliopangiwa maeneo haya ulikuwa kusaidia shughuli za mapokezi na kuwaelekeza wanafunzi wa CNMS wanaowasili kupitia vituo hivyo ili waweze kufika katika maeneo yaliyopangwa kwa ajili ya kuendelea na taratibu za usajili na mapokezi.

### 2.1.3. Hospitali ya Social

Kituo hiki kilipangiwa kiongozi mmoja kila siku kwa ajili ya kuwaongoza wanafunzi wa CNMS katika taratibu za uchunguzi wa afya zinazohitajika kwa ajili ya usajili. Kiongozi aliyepangiwa kituo hiki alitakiwa:
- Kuwaelekeza wanafunzi mahali pa kuanzia taratibu za uchunguzi.
- Kutoa maelekezo kuhusu hatua mbalimbali za kufuata katika hospitali.
- Kuwasaidia wanafunzi kuelewa vipimo vinavyohitajika na namna ya kuvipata.
- Kuhakikisha wanafunzi wanapata mwongozo unaowawezesha kukamilisha taratibu husika bila usumbufu usio wa lazima.

### 2.1.4. Hospitali ya CIVE

Kituo hiki pia kilipangiwa kiongozi mmoja kila siku kwa ajili ya kuwasaidia wanafunzi wa CNMS waliokuwa wakifika hospitalini kwa ajili ya kukamilisha taratibu za uchunguzi wa afya. Mbali na kuwaelekeza kuhusu hatua za uchunguzi na vipimo vinavyohitajika, kiongozi huyo alikuwa na jukumu la kuwapatia wanafunzi maelekezo ya kufika Utawala Mkuu wa CNMS ili waweze kuendelea na taratibu nyingine za kukamilisha usajili.

### 2.1.5. Kituo cha Daladala cha CIVE

Kituo hiki kilipangiwa kiongozi mmoja kila siku kwa ajili ya kuwapokea wanafunzi waliokuwa wakishushwa katika eneo hilo kupitia bajaji na vyombo vingine vya usafiri. Majukumu yake yalihusisha:
- Kuwapokea wanafunzi wanaowasili katika kituo hicho.
- Kuwaelekeza wanafunzi wanaohitaji huduma za uchunguzi wa afya katika Hospitali ya CIVE.
- Kuwaelekeza wanafunzi wanaohitaji kufika Utawala Mkuu wa CNMS.
- Kuwaelekeza wanafunzi na wazazi wao katika Block 11 CNMS, ambalo lilikuwa kituo rasmi cha mapokezi.

### 2.1.6. Uwanja wa Basketball

Kituo hiki kilipangiwa viongozi watano hadi sita kila siku kutokana na kuwa mojawapo ya maeneo yenye idadi kubwa ya wanafunzi wanaowasili. Ilielezwa kuwa wanafunzi wengi wa CNMS walikuwa wakishushwa katika eneo hili na magari yaliyokuwa yakisafirisha wanafunzi kutoka Stendi ya Nanenane na Stendi ya SGR. Majukumu ya viongozi katika kituo hiki yalikuwa:
- Kuwapokea wanafunzi wanaoshushwa na magari.
- Kuwasaidia wanafunzi kutambua kituo rasmi cha mapokezi.
- Kutoa maelekezo kuhusu hatua za awali za mapokezi.
- Kuratibu uelekezaji wa wanafunzi kwenda Block 11 CNMS kwa ajili ya kurekodiwa, kupata msaada wa usajili na huduma nyingine zinazohitajika.

### 2.1.7. Block 11 CNMS – Kituo Rasmi cha Mapokezi

Kituo hiki kilipangiwa viongozi watatu kila siku kutokana na majukumu yake ya msingi katika kupokea na kuhudumia wanafunzi wapya wa CNMS. Majukumu yaliyopangwa yalikuwa:
- Kuwapokea na kuwarekodi wanafunzi wote wa mwaka wa kwanza wanaofika katika kituo hicho.
- Kuwasaidia wanafunzi kuanza taratibu za usajili.
- Kutoa maelekezo na ufafanuzi kwa wanafunzi na wazazi wao kuhusu masuala mbalimbali yanayohusiana na kuanza masomo na maisha ya chuo.
- Kuwasaidia wanafunzi kupata taarifa sahihi kuhusu huduma na maeneo mbalimbali ya chuo.
- Kuratibu upatikanaji wa vyumba vya muda (*temporary rooms*) kwa wanafunzi wa mwaka wa kwanza wa CNMS.

**2.2 Neno kutoka kwa Mwenyekiti:** Mwenyekiti ALIWAPONGEZA wajumbe kwa michango yao iliyowezesha kupanga majukumu ya kila kituo kwa uwazi.

**2.3 Mwenyekiti ALIELEZA** kuwa mgawanyo wa vituo hivi saba utahakikisha kila mwanafunzi wa CNMS anapokelewa vizuri tangu anapowasili na anapata huduma za awali bila usumbufu.

**2.4 Mwenyekiti kupitia kikao hiki ALIELEKEZA** kuwa Kamati ya Mapokezi ya CNMS itatekeleza majukumu yake kupitia vituo saba (7) vilivyokubaliwa katika kikao.

## DONDOO NA 3: MFUMO WA UGAWAJI WA MAJUKUMU, MZUNGUKO WA WAJUMBE NA MAHUDHURIO

**3.1 ILIELEZWA** na Katibu Mkuu Mtendaji kuwa mgawanyo wa majukumu ungefanywa na Katibu Mkuu Mtendaji kwa kuzingatia mahitaji ya kila kituo, idadi ya viongozi wanaohitajika na mfumo wa kubadilishana vituo (*rotation system*), ili kuhakikisha:
- Kila mjumbe anapata nafasi ya kuhudumu katika maeneo tofauti.
- Uzoefu wa utekelezaji wa majukumu unasambazwa kwa wajumbe.
- Hakuna mjumbe anayebebeshwa majukumu ya kituo kimoja kwa muda mrefu bila kuzingatia mahitaji ya vituo vingine.
- Kazi zinagawanywa kwa kuzingatia usawa, uwezo na mahitaji ya utekelezaji.

Hata hivyo, kikao kilibaini changamoto ya idadi ndogo ya wajumbe, ambapo kamati ilikuwa na viongozi 15 pekee. Hali hiyo ilisababisha wakati mwingine baadhi ya wajumbe kubaki katika vituo vilevile kwa siku kadhaa mfululizo, ikiwemo hadi siku tatu, kutokana na mahitaji ya vituo na upungufu wa nguvu kazi. Aidha, iliazimiwa kuwepo kwa mfumo rasmi wa kufuatilia mahudhurio ambapo kila mjumbe alitakiwa kusaini fomu ya mahudhurio kila siku kati ya saa 12:00 asubuhi na saa 1:30 asubuhi kabla ya kuanza majukumu katika kituo alichopangiwa.

**3.2 Mwenyekiti ALIWAPONGEZA** wajumbe kwa kukubaliana kuendelea kutumia mfumo wa mzunguko kadiri mazingira na mahitaji ya utekelezaji yatakavyoruhusu pamoja na kuzingatia muda na nidhamu.

**3.3 Mwenyekiti ALIELEZA** kuwa mfumo wa mahudhurio unalenga kuhakikisha kila mjumbe anawajibika kwa kituo alichopangiwa na shughuli za mapokezi zinaanza kwa wakati uliopangwa.

**3.4 Mwenyekiti kupitia kikao hiki ALIELEKEZA** kuwa:
1. Katibu Mkuu Mtendaji atakuwa msimamizi wa uratibu na mgawanyo wa majukumu ya kila siku kwa wajumbe kulingana na mahitaji ya vituo.
2. Kila mjumbe atawajibika kufika kituoni kwa wakati na kusaini fomu ya mahudhurio kati ya saa 12:00 asubuhi na saa 1:30 asubuhi.
3. Mfumo wa kubadilishana vituo utatumika kadiri idadi ya wajumbe na mahitaji ya utekelezaji yatakavyoruhusu.

## DONDOO NA 4: USHIRIKIANO WA VITUO NA UTARATIBU WA MAPOKEZI YA WANAFUNZI WANAOWASILI NYAKATI ZA USIKU (SGR)

**4.1 ILIELEZWA** umuhimu wa vituo vyote kufanya kazi kwa ushirikiano badala ya kila kituo kufanya kazi kivyake. Baadhi ya vituo vilikuwa na shughuli zinazokamilika mapema, hususan Hospitali ya Social, Hospitali ya CIVE, Kituo cha Daladala cha CIVE na Utawala Mkuu wa CNMS, ambavyo kwa kawaida vilitarajiwa kukamilisha shughuli zake kufikia saa 1:00 usiku. Kwa upande mwingine, vituo vya Uwanja wa Basketball na Block 11 vilikuwa na majukumu yanayoendelea hadi wanafunzi wote watakapokuwa wamewasili, hususan wanaosafiri kwa mabasi kutoka Stendi ya SGR ambapo basi la mwisho lilitarajiwa kuwasili hadi majira ya saa 5:00 usiku.

**4.2 Neno kutoka kwa Mwenyekiti:** Mwenyekiti ALIWAPONGEZA viongozi kwa utayari wao wa kusaidiana baina ya vituo ili kuhakikisha wanafunzi wanaochelewa kuwasili nyakati za usiku wanahudumiwa kikamilifu.

**4.3 Mwenyekiti ALIELEZA** kuwa hakuna mwanafunzi wa CNMS anayepaswa kuachwa bila kupokelewa na kupewa maelekezo ya msingi kutokana na kuchelewa kuwasili, na shughuli za mapokezi hazitapaswa kusitishwa kabla ya kuwasili kwa basi la mwisho kutoka Stendi ya SGR.

**4.4 Mwenyekiti kupitia kikao hiki ALIELEKEZA** kuwa:
1. Kituo cha Uwanja wa Basketball kitaendelea kutoa huduma za mapokezi kwa wanafunzi wanaowasili.
2. Block 11 itaendelea kupokea, kurekodi na kusaidia wanafunzi kupata vyumba vya muda (*temporary rooms*).
3. Viongozi wanaomaliza majukumu yao mapema katika vituo vya awali wataelekezwa kwenda kusaidia vituo vya Uwanja wa Basketball na Block 11 ili kuongeza nguvu kazi.
4. Shughuli za mapokezi zitaendelea hadi basi la mwisho kutoka SGR litakapowasili (hadi majira ya saa 5:00 usiku) na wanafunzi wote waliomo watakapokuwa wamepokelewa na kusaidiwa kupata vyumba vya muda.

## DONDOO NA 5: VIKAO VYA TATHMINI YA KILA SIKU, UWAJIBIKAJI NA MUHTASARI WA MAAZIMIO

**5.1 ILIELEZWA** kuwa wajumbe wote wa Kamati ya Mapokezi watakuwa wakifanya kikao cha tathmini kila siku baada ya kukamilika kwa shughuli za mapokezi ili kufuatilia na kuboresha utekelezaji kwa siku zinazofuata, kujadili mafanikio katika kila kituo, changamoto zilizojitokeza, mapungufu katika mfumo wa ugawaji wa majukumu, mahitaji ya ziada ya nguvu kazi, namna ya kuboresha mawasiliano na ushirikiano kati ya vituo, na mikakati ya kuhakikisha changamoto hazijirudii siku inayofuata. Aidha, ilisisitizwa kuwa shughuli za mapokezi zilihitaji kujitoa kwa kiwango cha juu, uvumilivu na mshikamano, na hakuna mjumbe anayepaswa kutegeana kwa sababu uchovu na changamoto za kazi zilikuwa sehemu ya wajibu wa kila mmoja.

**5.2 Mwenyekiti ALIWAPONGEZA** wajumbe wote kwa kukubali uwajibikaji wa pamoja na kutoa taarifa za kila siku kwa uaminifu.

**5.3 Mwenyekiti ALIELEZA** kuwa mafanikio ya mapokezi yalitegemea ushirikiano wa kamati nzima na si juhudi za mtu mmoja au kituo kimoja pekee.

**5.4 Mwenyekiti kupitia kikao hiki ALIELEKEZA** utekelezaji wa maazimio yote kumi (10) ya kikao kama ifuatavyo:
1. Kamati ya Mapokezi ya CNMS itatekeleza majukumu yake kupitia vituo saba vilivyokubaliwa katika kikao.
2. Katibu Mkuu Mtendaji atakuwa msimamizi wa uratibu na mgawanyo wa majukumu ya kila siku kwa wajumbe kulingana na mahitaji ya vituo.
3. Kila mjumbe atawajibika kufika kituoni kwa wakati na kusaini fomu ya mahudhurio kati ya saa 12:00 asubuhi na saa 1:30 asubuhi.
4. Mfumo wa kubadilishana vituo utatumika kadiri idadi ya wajumbe na mahitaji ya utekelezaji yatakavyoruhusu.
5. Kila kituo kitatekeleza majukumu yake kwa kushirikiana na vituo vingine ili kuhakikisha wanafunzi wanapata huduma bila usumbufu.
6. Viongozi wanaomaliza majukumu yao mapema wataelekezwa kwenda kusaidia vituo vya Uwanja wa Basketball na Block 11.
7. Shughuli za mapokezi zitaendelea hadi basi la mwisho kutoka SGR litakapowasili na wanafunzi wote waliomo watakapokuwa wamepokelewa na kusaidiwa kupata vyumba vya muda.
8. Kila siku kutakuwa na kikao cha tathmini ya utekelezaji kitakachohusisha wajumbe wote wa kamati.
9. Kila mjumbe atawajibika kutekeleza majukumu yake kwa kujituma, nidhamu, ushirikiano na uzingatiaji wa maelekezo ya kiutendaji.
10. Changamoto zitakazojitokeza wakati wa utekelezaji zitajadiliwa katika vikao vya tathmini na kuwekwa mikakati ya kuzitatua kabla ya kuanza kwa shughuli za siku inayofuata.

## DONDOO NA 6: KUFUNGA KIKAO

**6.1** Mwenyekiti ALIWASHUKURU wajumbe kwa kikao kizuri na aliwapongeza wajumbe kwa michango yao, akisisitiza umuhimu wa kutekeleza maazimio yote yaliyofikiwa ili kila mjumbe atimize wajibu wake kwa kiwango kinachostahili. Aidha, Katibu Mkuu Mtendaji alisisitiza utayari wa kuratibu shughuli zote za kila siku, kusimamia mgawanyo wa majukumu, kufuatilia mahudhurio na kuhakikisha mawasiliano kati ya vituo yanaendelea kuwa madhubuti. Baada ya wajumbe wote kukubaliana kushirikiana kwa moyo mmoja katika kuwahudumia wanafunzi wa mwaka wa kwanza wa CNMS, Mwenyekiti ALIAHIRISHA kikao.
`;

const MINUTE_2_FULL_MARKDOWN = `# MUHTASARI WA KIKAO CHA PILI CHA BARAZA LA MAKATIBU (NDAKI YA SAYANSI ASILIA NA HISABATI - CNMS) CHA UCHAMBUZI, TATHMINI NA USAILI WA WAOMBAJI WA UDHAMINI WA MASOMO (UDOSO SCHOLARSHIP) KILICHOFANYIKA TAREHE 17 NOVEMBA 2026 KATIKA OFISI YA GAVANA KUANZIA SAA 1:00 USIKU

**Tarehe:** 17 Novemba 2026  
**Muda:** Saa 1:00 usiku  
**Mahali:** Ofisi ya Gavana, Ndaki ya Sayansi Asilia na Hisabati (CNMS)  
**Mwenyekiti wa Kikao:** Paul Elias Mashini – Gavana, UDOSO CNMS  
**Msimamizi wa Uratibu na Kumbukumbu:** Michael Fabian Jibulika – Katibu Mkuu Mtendaji, UDOSO CNMS  
**Washiriki:** Wajumbe 18 (Waliohudhuria: 12, Wasiokuwepo kwa Ruhusa: 4, Wasiokuwepo bila Ruhusa: 2).

---

## WALIOHUDHURIA:

### a) Wajumbe

1. Bw. Paul Mashini - Mwenyekiti (Gavana)
2. Bw. / Bi. Judemarry Methodius - Makamu Mwenyekiti (Naibu Gavana)
3. Bw. Michael Fabian Jibulika - Katibu (Katibu Mkuu Mtendaji)
4. Bw. Sabato Magendo - Mjumbe (Katibu wa Elimu na Uvumbuzi)
5. Bw. Japhet Lukas - Mjumbe (Naibu Katibu wa Fedha na Mikopo)
6. Bw. / Bi. Muzna Shomary - Mjumbe (Katibu wa Katiba, Sheria na Utawala Bora)
7. Bw. Bathromeo Kanyungu - Mjumbe (Katibu wa Michezo, Habari na Mawasiliano)
8. Bw. Robert Maule - Mjumbe (Katibu wa Afya, Chakula, Jinsia na Mahitaji Maalumu)
9. Bw. Paskali Alex - Mjumbe (Katibu wa Makazi, Miundombinu, Maji, Umeme na Mazingira)
10. Bw. / Bi. Banosye Jairo Enosi - Mualikwa (Mbunge, Block 10 – USRC CNMS)
11. Bw. Rafael Chesco Mpinge - Mualikwa (Mbunge, Block 12 – USRC CNMS)
12. Bw. / Bi. Mpaji Emily Mhungu - Mualikwa (Mbunge, Block 14 – USRC CNMS)

### b) Udhuru

**13.** Bw. / Bi. Dalin Mabuyu - Mjumbe (Naibu Katibu wa Elimu na Uvumbuzi) — *Hakuhudhuria (Kwa Ruhusa)*

**14.** Bi. Neema Katoto - Mjumbe (Katibu wa Fedha na Mikopo) — *Hakuhudhuria (Kwa Ruhusa)*

**15.** Bw. Razack Nkondi - Mjumbe (Katibu wa Ulinzi na Usafirishaji) — *Hakuhudhuria (Kwa Ruhusa)*

**16.** Bw. Samson Lyaki Bunzali - Mualikwa (Mbunge, Block 13 – USRC CNMS) — *Hakuhudhuria (Kwa Ruhusa)*

**17.** Bi. Isabela Kalalika - Mjumbe (Naibu Katibu wa Afya, Chakula, Jinsia na Mahitaji Maalumu) — *Hakuhudhuria (Bila Ruhusa)*

**18.** Bi. Saumu Maulid Funde - Mualikwa (Mbunge, Block 11 – USRC CNMS) — *Hakuhudhuria (Bila Ruhusa)*

**Muhtasari wa Mahudhurio:** Wajumbe walioorodheshwa: 18 | Waliohudhuria: 12 | Wasiokuwepo kwa ruhusa: 4 | Wasiokuwepo bila ruhusa: 2.

---

## DONDOO NA 1: UTANGULIZI

**1.1** Mwenyekiti alifungua kikao mnamo saa 1:00 usiku baada ya kuthibitisha akidi ya kikao cha uchambuzi, tathmini na usaili wa waombaji wa udhamini wa masomo kupitia mpango wa UDOSO Scholarship, kilichohusisha viongozi wa Ofisi ya Gavana, Wabunge wa Ndaki (USRC-CNMS), pamoja na Makatibu na Manaibu Katibu wa Sekretarieti mbalimbali za Serikali ya Wanafunzi (UDOSO).

**1.2** Mwenyekiti ALIWAPONGEZA wajumbe waliohudhuria kwa utayari na kujitolea kwao kushiriki kikao hiki cha tathmini ya waombaji wa mwaka wa kwanza wa CNMS.

**1.3** Mwenyekiti ALIELEZA kuwa kikao hiki kililenga kufanya tathmini ya kina ya hali za kiuchumi, kijamii na kifamilia za wanafunzi wa mwaka wa kwanza wa CNMS walioomba udhamini wa masomo, kuhakikisha mchakato wa kuchagua mnufaika unafanyika kwa kuzingatia haki, uwazi na uhalisia wa mahitaji, mazingira wanayotoka, changamoto zinazowakabili na kiwango cha msaada walichonacho kutoka vyanzo vingine, pamoja na kutoa nafasi ya usaili wa ana kwa ana kwa kila mwombaji. Aidha, kikao kilipitisha ajenda nane (8) zifuatazo:

1. Ufunguzi wa kikao na utambulisho wa madhumuni ya usaili.
2. Kupitia maombi ya wanafunzi walioomba udhamini wa masomo.
3. Kufanya usaili wa ana kwa ana kwa kila mwombaji.
4. Kuchambua hali za kiuchumi, kijamii na kifamilia za waombaji.
5. Kuthibitisha taarifa za waombaji kupitia viongozi wa serikali za mitaa wanakotoka.
6. Kulinganisha kiwango cha uhitaji wa kila mwombaji kwa kuzingatia mazingira yake.
7. Kutoa mapendekezo ya mnufaika wa udhamini wa masomo.
8. Kujadili hatua zinazofuata za kuwasilisha pendekezo kwa Kamati ya Utendaji (EXCOM).

## DONDOO NA 2: UTARATIBU WA USAILI NA UCHAMBUZI WA WAOMBAJI WATATU (3)

**2.1 ILIELEZWA** kuwa Katibu Mkuu Mtendaji aliratibu mwenendo wa shughuli za usaili ili taarifa za waombaji wote watatu (3) ziwasilishwe na kuchambuliwa kwa utaratibu unaomwezesha kila mjumbe kuelewa mazingira ya kila mwombaji kabla ya kutoa maoni yake. Kila mwombaji alipewa nafasi ya kueleza hali yake ya kifamilia, changamoto za kiuchumi, historia ya kielimu na sababu za kuomba udhamini, huku wajumbe wakiuliza maswali ya ziada. Mbali na maelezo hayo, kamati ilifanya uthibitisho wa taarifa muhimu kwa kuwasiliana na viongozi wa serikali za mitaa kutoka maeneo wanayotoka waombaji. Baada ya usaili, uchambuzi wa pamoja ulikuwa kama ifuatavyo:

### 2.2. MWOMBAJI WA KWANZA: BIGOLI RILO ALOYCE

**Programu:** Bachelor of Science in Mathematics | **Namba ya simu:** 0657 906 401 | **Makazi ya asili:** Sengerema, Mkoa wa Mwanza.

- **A. Hali ya kifamilia na kijamii:** Ni yatima wa baba na anaishi na mama yake mzazi anayejishughulisha na shughuli za kilimo. Yeye ni mtoto wa kwanza kwa mama yake, na familia ina watoto wengine pamoja na wategemezi watano (5) wanaomtegemea mama yake kwa mahitaji ya msingi, hali inayoifanya familia kuwa na majukumu makubwa ya kifedha juu ya chanzo kidogo cha kilimo.
- **B. Historia ya kiafya na athari zake kiuchumi:** Baada ya kuhitimu Kidato cha Sita mwaka 2023, alipata changamoto kubwa ya kiafya iliyosababisha ashindwe kuendelea na masomo ya chuo kikuu katika kipindi kilichotarajiwa. Mama yake alilazimika kutumia rasilimali chache za familia kugharamia matibabu yake, jambo lililoathiri zaidi uchumi wa familia.
- **C. Hali ya sasa ya masomo na mahitaji ya kifedha:** Aliripoti chuoni akiwa hana uhakika wa namna ya kugharamia masomo kutokana na kutopata mkopo wa HESLB katika awamu za awali. Changamoto za kiafya zilichangia kuchelewa kujiunga na elimu ya juu. Ilibainika kuwa hakuwa na chanzo cha uhakika cha kugharamia mahitaji ya kila siku, alikabiliwa na changamoto ya kumudu milo mitatu kwa siku, alikuwa bado hajakamilisha taratibu za usajili kutokana na ukosefu wa fedha, na hakuwa na uhakika wa msaada wa kifedha kutoka familia.
- **D. Uthibitisho kutoka kwa uongozi wa eneo analotoka:** Kamati iliwasiliana na Mwenyekiti wa Mtaa kupitia namba 0622 485 884, aliyethibitisha kuwa baada ya kuhitimu Kidato cha Sita, Bigoli alijishughulisha na shughuli za uvuvi ili kupata kipato cha kusaidia mama yake katika kulea na kugharamia mahitaji ya familia ikiwemo elimu ya wadogo zake, na kuendelea kwake na masomo kumeongeza mzigo wa kifedha kwa mama yake.
- **E. Tathmini ya kamati:** Kamati ilibaini kuwa Bigoli alikuwa katika mazingira magumu zaidi ya kiuchumi na kijamii kutokana na kukosa mkopo wa HESLB, kutokuwa na chanzo kingine cha uhakika na gharama za matibabu alizopitia; hali yake ilihitaji msaada wa haraka ili kuendelea na masomo na kukamilisha usajili.

### 2.3. MWOMBAJI WA PILI: LUBINZA MHOJA SYLVESTER

**Programu:** BSc. BB | **Namba ya simu:** 0742 038 430 | **Makazi ya asili:** Kisesa, Wilaya ya Magu, Mkoa wa Mwanza.

- **A. Hali ya kifamilia na kijamii:** Anaishi na mama yake baada ya wazazi wake kutengana, na baba yake hajihusishi na majukumu ya malezi wala kugharamia mahitaji ya familia. Ni mtoto wa pili kati ya watoto sita (6), mama yake akiwa ndiye anayebeba jukumu kubwa la kuhudumia familia, na kaka yake mkubwa alihitimu elimu ya msingi akijishughulisha na kilimo kidogo kwa mahitaji ya chakula.
- **B. Uthibitisho kutoka kwa uongozi wa eneo analotoka:** Kamati iliwasiliana na Mwenyekiti wa Mtaa kupitia namba 0756 441 243, aliyeeleza kuwa familia hiyo ina hali duni ya kiuchumi, mama ndiye nguzo kuu, na familia imekuwa ikitegemea kipato kidogo na msaada wa mara kwa mara kutoka ofisi ya mtaa.
- **C. Changamoto binafsi na hali ya masomo:** Ana changamoto ya uoni hafifu, hususan katika kuona vitu vilivyo mbali, iliyoanza baada ya kuhitimu Kidato cha Nne, lakini aliendelea na kufanikiwa kujiunga na chuo kikuu. Alikuwa amepata kiasi kidogo cha mkopo kutoka Bodi ya Mikopo (HESLB) baada ya kuwasilisha rufaa (*appeal*).
- **D. Tathmini ya kamati:** Kamati ilitambua changamoto zake za kiuchumi na kijamii, lakini ilizingatia kuwa tayari alikuwa amepata sehemu ya msaada wa kifedha kupitia mkopo wa HESLB baada ya rufaa katika kulinganisha kiwango cha uhitaji wake na wa waombaji wengine.

### 2.4. MWOMBAJI WA TATU: TRYPHINAH KOKUBANZA TRYPHON

**Namba ya simu:** 0797 600 130 | **Makazi ya asili:** Bukoba, Mkoa wa Kagera.

- **A. Hali ya kifamilia na kijamii:** Anaishi na wazazi wake wote wawili na ni mtoto wa pili kati ya watoto sita (6). Mama yake ni Afisa Kilimo, wakati baba yake kwa sasa hana ajira ingawa aliwahi kuwa na kazi hapo awali na wote wawili waliweza kugharamia mahitaji ya familia na elimu ya watoto wao.
- **B. Historia ya elimu na mabadiliko ya hali ya kiuchumi:** Elimu yake ya msingi na sekondari ya kawaida (*O-Level*) aliipata katika shule binafsi (*Private Schools*) wakati wazazi wote walipokuwa na ajira, lakini hali ilibadilika baada ya baba yake kukosa ajira na kumwacha mama yake kubeba jukumu kubwa la familia.
- **C. Sababu za kuomba udhamini:** Alihitaji msaada wa kifedha kwa ajili ya kugharamia ada ya masomo kutokana na majukumu makubwa yanayomkabili mama yake, ambaye amekuwa akikabiliwa na madeni kutokana na kuongezeka kwa mahitaji na kupungua kwa vyanzo vya mapato.
- **D. Tathmini ya kamati:** Kamati ilitambua changamoto hizo za kiuchumi, lakini katika ulinganisho wa jumla ilizingatia pia uwepo wa wazazi wote wawili, hali ya ajira ya mama yake na mazingira ya kifamilia ukilinganisha na waombaji wengine.

**2.5 Neno kutoka kwa Mwenyekiti:** Mwenyekiti ALIWAPONGEZA wajumbe kwa kufanya usaili wa haki, maswali ya kina na uhakiki wa moja kwa moja kwa viongozi wa serikali za mitaa.

## DONDOO NA 3: UCHAMBUZI WA JUMLA, ULINGANISHO WA WAOMBAJI NA PENDEKEZO LA MNUFAIKA

**3.1 ILIELEZWA** baada ya kukamilika kwa usaili na uthibitisho wa taarifa kutoka kwa viongozi wa maeneo husika kuwa kamati ilifanya ulinganisho wa pamoja kwa kuzingatia mambo sita (6) yafuatayo:

1. **Hali ya kifamilia:** Idadi ya wategemezi, mazingira ya malezi na uwezo wa familia kugharamia mahitaji ya mwanafunzi.
2. **Hali ya kiuchumi:** Uwepo au kutokuwepo kwa chanzo cha uhakika cha mapato katika familia.
3. **Hali ya ufadhili:** Kiwango cha mkopo au msaada wa kifedha ambao mwombaji tayari alikuwa amepata kutoka HESLB au vyanzo vingine.
4. **Mahitaji ya msingi:** Uwezo wa mwanafunzi kugharamia chakula, malazi, ada na mahitaji mengine muhimu ya masomo.
5. **Changamoto binafsi:** Mazingira ya kiafya na kijamii yaliyoathiri uwezo wa mwombaji kuendelea na masomo.
6. **Uthibitisho wa taarifa:** Uhalisia wa maelezo yaliyotolewa na waombaji kwa kuzingatia uthibitisho uliopatikana kutoka kwa viongozi wa maeneo wanayotoka.

Kutokana na uchambuzi huo, ilibainika kuwa Bigoli Rilo Aloyce alikuwa katika mazingira yenye uhitaji wa dharura zaidi kuliko Lubinza Mhoja Sylvester (ambaye tayari alipata kiasi fulani cha mkopo wa HESLB baada ya rufaa) na Tryphinah Kokubanza Tryphon (ambaye ana wazazi wote wawili na chanzo cha mapato kupitia ajira ya mama yake kama Afisa Kilimo).

**3.2 Mwenyekiti ALIWAPONGEZA** wajumbe kwa uamuzi wa pamoja wenye uwazi na uadilifu wa hali ya juu.

**3.3 Mwenyekiti ALIELEZA** kuwa kutokana na majadiliano hayo, kikao kiliazimia kwa kauli moja **kumpendekeza BIGOLI RILO ALOYCE, mwanafunzi wa Bachelor of Science in Mathematics, kuwa mnufaika anayependekezwa wa UDOSO Scholarship kwa awamu hii**, kwa kuzingatia msingi wa sababu kuu tano:
- **A. Kukosekana kwa chanzo kingine cha ufadhili:** Bigoli hakuwa amepata mkopo wa HESLB katika awamu zilizotangulia na hakuwa na chanzo kingine cha uhakika cha kujikimu chuoni.
- **B. Uhitaji wa msaada wa haraka:** Mwombaji alikuwa bado hajakamilisha taratibu za usajili kutokana na changamoto za kifedha, huku akishindwa kumudu mahitaji muhimu ya msingi ikiwemo chakula.
- **C. Mazingira magumu ya kifamilia:** Ni yatima wa baba na anaishi na mama yake ambaye ni mkulima mdogo mwenye jukumu la kuhudumia wategemezi wengine watano.
- **D. Athari za changamoto za kiafya katika uchumi wa familia:** Gharama za matibabu aliyopitia baada ya kuhitimu Kidato cha Sita ziliathiri kwa kiasi kikubwa uwezo wa kifedha wa familia.
- **E. Matokeo ya ulinganisho wa waombaji:** Alikuwa na kiwango kikubwa zaidi cha uhitaji wa dharura kulingana na uchambuzi linganishi wa waombaji wote.

**3.4 Mwenyekiti kupitia kikao hiki ALIELEKEZA** kuwa pendekezo la kumpa kipaumbele Bigoli Rilo Aloyce liwasilishwe rasmi mbele ya Kamati ya Utendaji (EXCOM) kwa ajili ya kupitia, kufanya uhakiki wa mwisho na kutoa uamuzi wa kuidhinisha udhamini huo kwa mujibu wa taratibu za Serikali ya Wanafunzi, ikisisitizwa kuwa uteuzi wa mwisho na utekelezaji utategemea idhini ya chombo husika. Maazimio ya kikao yaliainishwa kama ifuatavyo:

| Na. | Azimio | Hatua inayofuata |
|---|---|---|
| 01 | Usaili wa waombaji wote watatu umekamilika. | Imekamilika |
| 02 | Taarifa za waombaji zimechambuliwa na kuthibitishwa kwa viongozi wa maeneo yao. | Imekamilika |
| 03 | Bigoli Rilo Aloyce amependekezwa kuwa mnufaika wa UDOSO Scholarship kwa awamu hii. | Imewasilishwa kwa hatua inayofuata |
| 04 | Pendekezo liwasilishwe kwa Kamati ya Utendaji (EXCOM). | Inasubiri uhakiki na idhini |
| 05 | Uamuzi wa mwisho kuhusu udhamini ufanywe na chombo husika. | Inasubiri maamuzi |

## DONDOO NA 4: KUFUNGA KIKAO

**4.1** Mwenyekiti ALIWASHUKURU wajumbe kwa kikao kizuri na aliwapongeza wajumbe kwa michango yao, akisisitiza umuhimu wa kuhakikisha mpango wa UDOSO Scholarship unatekelezwa kwa kuzingatia misingi ya haki, uwazi, usawa na mahitaji halisi ya wanafunzi. Aidha, wajumbe walikubaliana kuwa udhamini huu unapaswa kuwa sehemu ya jitihada za Serikali ya Wanafunzi kusaidia wanaokabiliwa na changamoto kubwa za kiuchumi na kijamii, na Katibu Mkuu Mtendaji alihakikisha kuwa matokeo ya majadiliano, uchambuzi wa waombaji na pendekezo lililofikiwa yanarekodiwa kwa kumbukumbu rasmi na kuwasilishwa mbele ya Kamati ya Utendaji (EXCOM). Kikao kiliahirishwa baada ya makubaliano hayo.
`;

const parsed1 = parseMarkdownToMinuteDraft(MINUTE_1_FULL_MARKDOWN);
const parsed2 = parseMarkdownToMinuteDraft(MINUTE_2_FULL_MARKDOWN);

export const INITIAL_GOVERNOR_MINUTES: InitialGovernorMinuteSeed[] = [
  {
    id: 'min_gav_2026_10_15',
    meetingDateIso: '2026-10-15',
    meetingDateLabel: parsed1.meetingDateLabel || '15 Oktoba 2026',
    meetingTime: parsed1.meetingTime || 'Saa 1:00 usiku',
    venue: parsed1.venue || 'Ofisi ya Gavana, Ndaki ya Sayansi Asilia na Hisabati (CNMS)',
    chairperson: parsed1.chairperson || 'Paul Elias Mashini – Gavana, UDOSO CNMS',
    secretaryCoordinator:
      parsed1.secretaryCoordinator ||
      'Michael Fabian Jibulika – Katibu Mkuu Mtendaji, UDOSO CNMS',
    participantsSummary:
      parsed1.participantsSummary ||
      'Wajumbe 15 wa Kamati ya Mapokezi ya Wanafunzi wa Mwaka wa Kwanza, CNMS (Wote walihudhuria).',
    title:
      parsed1.title ||
      'MUHTASARI WA KIKAO CHA KWANZA CHA BARAZA LA MAKATIBU (NDAKI YA SAYANSI ASILIA NA HISABATI - CNMS) KUHUSU MAANDALIZI, URATIBU NA UTEKELEZAJI WA MAPOKEZI YA MWAKA WA KWANZA 2026/2027 KILICHOFANYIKA TAREHE 15 OKTOBA 2026 KATIKA OFISI YA GAVANA KUANZIA SAA 1:00 USIKU',
    blocks: parsed1.blocks.slice(0, 215),
    signatoryLeaderIds: ['michael_jibulika', 'paul_mashini'],
    signOffDateText: '15/10/2026',
    signOffDateColor: 'blue',
    includeSignOffDateInk: true,
    includeStamp: true,
    includeQr: true,
    status: 'final',
  },
  {
    id: 'min_gav_2026_11_17',
    meetingDateIso: '2026-11-17',
    meetingDateLabel: parsed2.meetingDateLabel || '17 Novemba 2026',
    meetingTime: parsed2.meetingTime || 'Saa 1:00 usiku',
    venue: parsed2.venue || 'Ofisi ya Gavana, Ndaki ya Sayansi Asilia na Hisabati (CNMS)',
    chairperson: parsed2.chairperson || 'Paul Elias Mashini – Gavana, UDOSO CNMS',
    secretaryCoordinator:
      parsed2.secretaryCoordinator ||
      'Michael Fabian Jibulika – Katibu Mkuu Mtendaji, UDOSO CNMS',
    participantsSummary:
      parsed2.participantsSummary ||
      'Wajumbe 18 (Waliohudhuria: 12, Wasiokuwepo kwa Ruhusa: 4, Wasiokuwepo bila Ruhusa: 2).',
    title:
      parsed2.title ||
      'MUHTASARI WA KIKAO CHA PILI CHA BARAZA LA MAKATIBU (NDAKI YA SAYANSI ASILIA NA HISABATI - CNMS) CHA UCHAMBUZI, TATHMINI NA USAILI WA WAOMBAJI WA UDHAMINI WA MASOMO (UDOSO SCHOLARSHIP) KILICHOFANYIKA TAREHE 17 NOVEMBA 2026 KATIKA OFISI YA GAVANA KUANZIA SAA 1:00 USIKU',
    blocks: parsed2.blocks.slice(0, 215),
    signatoryLeaderIds: ['michael_jibulika', 'paul_mashini'],
    signOffDateText: '17/11/2026',
    signOffDateColor: 'blue',
    includeSignOffDateInk: true,
    includeStamp: true,
    includeQr: true,
    status: 'final',
  },
];
