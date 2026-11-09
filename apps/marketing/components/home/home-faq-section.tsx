import { SolutionFaqs } from "@/components/solutions/solution-faqs";
import { HOME_FAQS } from "@/lib/seo/home-faqs";

export function HomeFaqSection() {
  return (
    <SolutionFaqs
      headline="Frequently asked questions"
      faqs={HOME_FAQS.map((faq, index) => ({
        id: `home-faq-${index}`,
        question: faq.question,
        answer: faq.answer,
      }))}
    />
  );
}
