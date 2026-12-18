using System.Security.Cryptography;
using System.Text;
using Lingua.Api.Modules.Academic;
using Lingua.Api.Modules.Games;
using Microsoft.EntityFrameworkCore;

namespace Lingua.Api.Data.Seed;

/// <summary>Global Pool (TenantId = NULL) A1 content: 10 words + 5 grammar items for each of the 6 languages. Idempotent.</summary>
public static class GameSeed
{
    private record V(string Word, string Tr, string Example, string? Tag);
    private record G(GrammarKind Kind, string[] Tokens, string[] Options, int? Blank, string Tr, string Why);

    public static async Task SeedAsync(AppDbContext db)
    {
        var vocabIds = (await db.VocabularyItems.Where(x => x.TenantId == null).Select(x => x.Id).ToListAsync()).ToHashSet();
        var grammarIds = (await db.GrammarItems.Where(x => x.TenantId == null).Select(x => x.Id).ToListAsync()).ToHashSet();

        foreach (var (lang, words) in Vocabulary)
            foreach (var v in words)
            {
                var id = Id($"vocab:{lang}:A1:{v.Word}");
                if (vocabIds.Contains(id)) continue;
                db.VocabularyItems.Add(new VocabularyItem
                {
                    Id = id, TenantId = null, Language = lang, Level = "A1", UnitNo = 1, Word = v.Word, MeaningTr = v.Tr,
                    ExampleSentence = v.Example, GrammarTag = v.Tag, IsRtl = lang == TargetLang.AR
                });
            }

        foreach (var (lang, items) in Grammar)
            foreach (var g in items)
            {
                var id = Id($"grammar:{lang}:A1:{string.Join(' ', g.Tokens)}");
                if (grammarIds.Contains(id)) continue;
                var cloze = g.Kind == GrammarKind.Cloze;
                db.GrammarItems.Add(new GrammarItem
                {
                    Id = id, TenantId = null, Language = lang, Level = "A1", UnitNo = 1, Kind = g.Kind, IsRtl = lang == TargetLang.AR,
                    Payload = new GrammarPayload
                    {
                        Tokens = [.. g.Tokens], BlankIndex = g.Blank, Options = [.. g.Options],
                        CorrectAnswer = cloze ? g.Tokens[g.Blank!.Value] : string.Join(' ', g.Tokens),
                        Explanation = g.Why, TranslationTr = g.Tr
                    }
                });
            }
        await db.SaveChangesAsync();
    }

    private static Guid Id(string key) => new(MD5.HashData(Encoding.UTF8.GetBytes(key)));

    private static G SB(string tr, string why, string[] tokens, params string[] distractors) => new(GrammarKind.SentenceBuilder, tokens, distractors, null, tr, why);
    private static G CL(string tr, string why, string[] tokens, int blank, params string[] options) => new(GrammarKind.Cloze, tokens, options, blank, tr, why);

    private static readonly Dictionary<TargetLang, V[]> Vocabulary = new()
    {
        [TargetLang.EN] =
        [
            new("apple", "elma", "I eat an apple.", "noun"), new("book", "kitap", "This is my book.", "noun"),
            new("water", "su", "I drink water.", "noun"), new("house", "ev", "The house is big.", "noun"),
            new("cat", "kedi", "The cat is small.", "noun"), new("school", "okul", "I go to school.", "noun"),
            new("friend", "arkadaş", "She is my friend.", "noun"), new("red", "kırmızı", "The apple is red.", "adjective"),
            new("eat", "yemek yemek", "We eat bread.", "verb"), new("big", "büyük", "It is a big city.", "adjective")
        ],
        [TargetLang.DE] =
        [
            new("Hund", "köpek", "Der Hund ist groß.", "der"), new("Katze", "kedi", "Die Katze schläft.", "die"),
            new("Haus", "ev", "Das Haus ist neu.", "das"), new("Buch", "kitap", "Das Buch ist gut.", "das"),
            new("Wasser", "su", "Ich trinke Wasser.", "das"), new("Apfel", "elma", "Der Apfel ist rot.", "der"),
            new("Schule", "okul", "Die Schule ist groß.", "die"), new("Freund", "arkadaş", "Er ist mein Freund.", "der"),
            new("Tisch", "masa", "Der Tisch ist braun.", "der"), new("Mutter", "anne", "Meine Mutter kocht.", "die")
        ],
        [TargetLang.FR] =
        [
            new("chat", "kedi", "Le chat dort.", "le"), new("maison", "ev", "La maison est grande.", "la"),
            new("livre", "kitap", "Le livre est sur la table.", "le"), new("eau", "su", "Je bois de l'eau.", "l'"),
            new("pomme", "elma", "Je mange une pomme.", "la"), new("école", "okul", "L'école est près d'ici.", "l'"),
            new("ami", "arkadaş", "C'est mon ami.", "l'"), new("table", "masa", "La table est ronde.", "la"),
            new("pain", "ekmek", "J'aime le pain.", "le"), new("mère", "anne", "Ma mère travaille.", "la")
        ],
        [TargetLang.RU] =
        [
            new("дом", "ev", "Это мой дом.", "masc"), new("книга", "kitap", "Это новая книга.", "fem"),
            new("вода", "su", "Я пью воду.", "fem"), new("кошка", "kedi", "Кошка спит.", "fem"),
            new("яблоко", "elma", "Я ем яблоко.", "neut"), new("школа", "okul", "Школа большая.", "fem"),
            new("друг", "arkadaş", "Он мой друг.", "masc"), new("мама", "anne", "Моя мама дома.", "fem"),
            new("хлеб", "ekmek", "Я люблю хлеб.", "masc"), new("стол", "masa", "Стол большой.", "masc")
        ],
        [TargetLang.AR] =
        [
            new("كتاب", "kitap", "هذا كتاب جديد.", "masc"), new("بيت", "ev", "البيت كبير.", "masc"),
            new("ماء", "su", "أشرب الماء.", "masc"), new("قطة", "kedi", "القطة صغيرة.", "fem"),
            new("تفاحة", "elma", "آكل تفاحة.", "fem"), new("مدرسة", "okul", "المدرسة قريبة.", "fem"),
            new("صديق", "arkadaş", "هو صديقي.", "masc"), new("أم", "anne", "أمي في البيت.", "fem"),
            new("خبز", "ekmek", "أحب الخبز.", "masc"), new("طاولة", "masa", "الطاولة كبيرة.", "fem")
        ],
        [TargetLang.ES] =
        [
            new("casa", "ev", "La casa es grande.", "la"), new("libro", "kitap", "El libro es nuevo.", "el"),
            new("agua", "su", "Bebo agua.", "el"), new("gato", "kedi", "El gato duerme.", "el"),
            new("manzana", "elma", "Como una manzana.", "la"), new("escuela", "okul", "La escuela es grande.", "la"),
            new("amigo", "arkadaş", "Él es mi amigo.", "el"), new("madre", "anne", "Mi madre trabaja.", "la"),
            new("pan", "ekmek", "Me gusta el pan.", "el"), new("mesa", "masa", "La mesa es grande.", "la")
        ]
    };

    private static readonly Dictionary<TargetLang, G[]> Grammar = new()
    {
        [TargetLang.EN] =
        [
            SB("Ben bir elma yerim.", "Özne + fiil + a/an + nesne.", ["I", "eat", "an", "apple"], "eats", "a"),
            SB("O benim arkadaşım.", "'She' ile 'is' kullanılır.", ["She", "is", "my", "friend"], "are", "me"),
            SB("Kedi büyük.", "Tekil özne + is.", ["The", "cat", "is", "big"], "are", "a"),
            CL("Ben bir öğrenciyim.", "'I' ile 'am' kullanılır.", ["I", "am", "a", "student"], 1, "am", "is", "are"),
            CL("O su içer.", "3. tekil kişide fiile -s eklenir.", ["She", "drinks", "water"], 1, "drink", "drinks", "drinking")
        ],
        [TargetLang.DE] =
        [
            SB("Benim bir köpeğim var.", "Akkusativ: der Hund → einen Hund.", ["Ich", "habe", "einen", "Hund"], "bin", "ein"),
            SB("Kitap yeni.", "Fiil ikinci sırada durur.", ["Das", "Buch", "ist", "neu"], "sind", "der"),
            SB("O su içer.", "sie + trinkt (3. tekil).", ["Sie", "trinkt", "Wasser"], "trinke", "Brot"),
            CL("Benim adım Anna.", "ich + heiße.", ["Ich", "heiße", "Anna"], 1, "heiße", "heißt", "heißen"),
            CL("Bu bir kedi.", "die Katze (dişil) → eine Katze.", ["Das", "ist", "eine", "Katze"], 2, "ein", "eine", "einen")
        ],
        [TargetLang.FR] =
        [
            SB("Ekmeği severim.", "Eril isim: le pain.", ["J'aime", "le", "pain"], "la", "les"),
            SB("O benim arkadaşım (kız).", "Ünlüyle başlayan dişil isimde mon amie kullanılır.", ["Elle", "est", "mon", "amie"], "sont", "ma"),
            SB("Kedi küçük.", "Eril isim: le chat.", ["Le", "chat", "est", "petit"], "La", "sont"),
            CL("Ben öğrenciyim.", "je + suis (être).", ["Je", "suis", "étudiant"], 1, "suis", "es", "est"),
            CL("Biz bir elma yeriz.", "nous + -ons.", ["Nous", "mangeons", "une", "pomme"], 1, "mange", "mangeons", "mangez")
        ],
        [TargetLang.RU] =
        [
            SB("Bu benim evim.", "дом eril: мой дом.", ["Это", "мой", "дом"], "моя", "мои"),
            SB("Ben kitap okuyorum.", "Yönelme (Akkusativ) hâli: книга → книгу.", ["Я", "читаю", "книгу"], "книга", "читает"),
            SB("Annem evde.", "мама dişil: моя мама.", ["Моя", "мама", "дома"], "мой", "в"),
            CL("Bu benim kitabım.", "книга dişil → моя.", ["Это", "моя", "книга"], 1, "мой", "моя", "моё"),
            CL("Ben su içiyorum.", "я + пью.", ["Я", "пью", "воду"], 1, "пью", "пьёшь", "пьёт")
        ],
        [TargetLang.AR] =
        [
            SB("Bu yeni bir kitap.", "Eril isim için هذا kullanılır.", ["هذا", "كتاب", "جديد"], "هذه", "جديدة"),
            SB("Ben ekmeği severim.", "Özne + fiil + nesne.", ["أنا", "أحب", "الخبز"], "هو", "خبز"),
            SB("Kedi evde.", "في 'içinde' anlamındadır.", ["القطة", "في", "البيت"], "على", "كتاب"),
            CL("Bu yeni bir okul.", "مدرسة dişil → هذه.", ["هذه", "مدرسة", "جديدة"], 1, "مدرسة", "كتاب", "بيت"),
            CL("Ben su içerim.", "أنا + أشرب (1. tekil).", ["أنا", "أشرب", "الماء"], 1, "أشرب", "تشرب", "يشرب")
        ],
        [TargetLang.ES] =
        [
            SB("Bir kedim var.", "tener: yo tengo.", ["Yo", "tengo", "un", "gato"], "tiene", "una"),
            SB("Ev büyük.", "Dişil isim: la casa.", ["La", "casa", "es", "grande"], "el", "son"),
            SB("O su içer.", "ella + bebe.", ["Ella", "bebe", "agua"], "bebo", "pan"),
            CL("Ben öğrenciyim.", "yo + soy (ser).", ["Yo", "soy", "estudiante"], 1, "soy", "eres", "es"),
            CL("Bu büyük bir masa.", "mesa dişil → una.", ["Es", "una", "mesa", "grande"], 1, "un", "una", "unos")
        ]
    };
}
